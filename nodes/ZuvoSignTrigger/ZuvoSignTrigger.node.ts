import {
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';
import { checkId, verifySignature, zuvoRequest } from '../ZuvoSign/shared/transport';

/**
 * Starts a workflow when something happens to a signature request. n8n gives ZuvoSign its webhook address when the
 * workflow is activated (a webhook endpoint that belongs to this credential), and removes it when the workflow stops.
 * Each delivery is checked against the endpoint's own secret (HMAC SHA-256 of "<t>.<body>", at most 5 minutes old);
 * then the request is read again from the API, so a forged delivery can never put words into a workflow.
 */
const EVENTS = [
	{ name: 'Request Cancelled', value: 'envelope.voided', description: 'You or your team cancelled a request' },
	{ name: 'Request Completed', value: 'envelope.completed', description: 'Everyone has signed; the signed PDF is ready' },
	{ name: 'Request Declined', value: 'envelope.declined', description: 'Someone declined to sign' },
	{ name: 'Request Expired', value: 'envelope.expired', description: 'A request ran out of time' },
	{ name: 'Request Sent', value: 'envelope.sent', description: 'A request went out for signature' },
	{ name: 'Request Viewed', value: 'envelope.viewed', description: 'Someone opened a request' },
	{ name: 'Signer Signed', value: 'envelope.signed', description: 'One person signed, even if others still have to' },
];

export class ZuvoSignTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ZuvoSign Trigger',
		name: 'zuvoSignTrigger',
		icon: { light: 'file:../../icons/zuvosign.svg', dark: 'file:../../icons/zuvosign.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when a ZuvoSign signature request is sent, viewed, signed, completed, declined, cancelled or expired',
		defaults: { name: 'ZuvoSign Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{ name: 'zuvoSignApi', required: true, displayOptions: { show: { authentication: ['apiKey'] } } },
			{ name: 'zuvoSignOAuth2Api', required: true, displayOptions: { show: { authentication: ['oAuth2'] } } },
		],
		webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' }],
		properties: [
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'options',
				options: [
					{ name: 'API Key', value: 'apiKey' },
					{ name: 'OAuth2', value: 'oAuth2' },
				],
				default: 'apiKey',
			},
			{
				displayName: 'Trigger On',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['envelope.completed'],
				description: 'The events that start the workflow',
				options: EVENTS,
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Include Request Details',
						name: 'includeRequest',
						type: 'boolean',
						default: true,
						description: 'Whether to read the request again from ZuvoSign and add it to the output, with its people and their status',
					},
				],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (!data.endpointId) return false;
				try {
					const id = checkId.call(this, data.endpointId, 'whe', 'webhook endpoint');
					const e = (await zuvoRequest.call(this, 'GET', `/v1/webhook-endpoints/${id}`)) as unknown as { url?: string; enabled?: boolean };
					if (e.url === this.getNodeWebhookUrl('default') && e.enabled !== false) return true;
				} catch (error) {
					// Gone or refused: a new endpoint is made.
					this.logger.debug(`ZuvoSign webhook endpoint not found, a new one will be made: ${(error as Error).message}`);
				}
				delete data.endpointId;
				delete data.secret;
				return false;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const url = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events', []) as string[];
				const e = (await zuvoRequest.call(this, 'POST', '/v1/webhook-endpoints', {
					body: { url, events: events.length ? events : ['envelope.completed'], description: 'n8n workflow' },
				})) as unknown as { id?: string; secret?: string };
				if (!e.id || !e.secret) return false;
				const data = this.getWorkflowStaticData('node');
				data.endpointId = e.id;
				data.secret = e.secret;
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.endpointId) {
					try {
						const id = checkId.call(this, data.endpointId, 'whe', 'webhook endpoint');
						await zuvoRequest.call(this, 'DELETE', `/v1/webhook-endpoints/${id}`);
					} catch (error) {
						// Already gone (for example removed on zuvosign.com).
						this.logger.debug(`ZuvoSign webhook endpoint could not be removed: ${(error as Error).message}`);
					}
				}
				delete data.endpointId;
				delete data.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject() as unknown as { rawBody?: Buffer; body?: unknown; headers: Record<string, string | string[] | undefined> };
		const res = this.getResponseObject();
		const data = this.getWorkflowStaticData('node');
		const body = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body ?? {});
		const header = req.headers['zuvosign-signature'];
		if (!verifySignature(data.secret as string | undefined, body, Array.isArray(header) ? header[0] : header)) {
			res.status(401).json({ error: 'The signature is missing or not right.' });
			return { noWebhookResponse: true };
		}
		let ev: { id?: string; type?: string; created?: string; mode?: string; data?: { envelope?: { id?: string }; recipient?: IDataObject } };
		try {
			ev = JSON.parse(body);
		} catch {
			return { workflowData: [] };
		}
		const events = this.getNodeParameter('events', []) as string[];
		const envelopeId = ev?.data?.envelope?.id;
		if (!ev?.type || !events.includes(ev.type) || typeof envelopeId !== 'string' || !/^env_[0-9a-f]{32}$/.test(envelopeId)) return { workflowData: [] };
		const out: IDataObject = { event_id: ev.id ?? null, event: ev.type, occurred_at: ev.created ?? null, mode: ev.mode ?? null, request_id: envelopeId, recipient: ev.data?.recipient ?? null };
		const options = this.getNodeParameter('options', {}) as { includeRequest?: boolean };
		if (options.includeRequest !== false) {
			out.request = await zuvoRequest.call(this, 'GET', `/v1/envelopes/${envelopeId}`);
		}
		return { workflowData: [this.helpers.returnJsonArray([out])] };
	}
}
