import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodeListSearchResult,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';
import { documentFields, documentOperations, requestFields, requestOperations, templateFields, templateOperations } from './shared/descriptions';
import { checkId, multipart, safeFileName, zuvoList, zuvoRequest } from './shared/transport';

const MB = 1024 * 1024;
const EMAIL_RE = /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$/;

type Person = { name?: string; email?: string };

function peopleOf(this: IExecuteFunctions, raw: unknown, what: string, i: number): Array<{ name: string; email: string }> {
	const list = ((raw as { person?: Person[] })?.person ?? []) as Person[];
	return list.map((p) => {
		const name = String(p.name ?? '').trim();
		const email = String(p.email ?? '').trim();
		if (!name) throw new NodeOperationError(this.getNode(), `Give a name for each ${what}.`, { itemIndex: i });
		if (!EMAIL_RE.test(email)) throw new NodeOperationError(this.getNode(), `"${email.slice(0, 80)}" is not an email address.`, { itemIndex: i });
		return { name: name.slice(0, 120), email: email.slice(0, 200) };
	});
}

function locatorValue(this: IExecuteFunctions, name: string, i: number): string {
	return String(this.getNodeParameter(name, i, '', { extractValue: true }) ?? '');
}

export class ZuvoSign implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ZuvoSign',
		name: 'zuvoSign',
		icon: { light: 'file:../../icons/zuvosign.svg', dark: 'file:../../icons/zuvosign.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send PDFs for e-signature, follow and download signed documents, and check signed PDFs with ZuvoSign',
		defaults: { name: 'ZuvoSign' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{ name: 'zuvoSignApi', required: true, displayOptions: { show: { authentication: ['apiKey'] } } },
			{ name: 'zuvoSignOAuth2Api', required: true, displayOptions: { show: { authentication: ['oAuth2'] } } },
		],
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
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Document', value: 'document' },
					{ name: 'Signature Request', value: 'signatureRequest' },
					{ name: 'Template', value: 'template' },
				],
				default: 'signatureRequest',
			},
			requestOperations,
			...requestFields,
			templateOperations,
			...templateFields,
			documentOperations,
			...documentFields,
		],
	};

	methods = {
		listSearch: {
			async searchRequests(this: ILoadOptionsFunctions, filter?: string): Promise<INodeListSearchResult> {
				const rows = await zuvoList.call(this, '/v1/envelopes', {}, false, 100);
				const words = (filter ?? '').toLowerCase();
				return {
					results: rows
						.filter((e) => !words || String(e.title ?? '').toLowerCase().includes(words) || String(e.id).includes(words))
						.map((e) => ({ name: `${String(e.title ?? e.id)} (${String(e.status ?? '')})`, value: String(e.id) })),
				};
			},
			async searchTemplates(this: ILoadOptionsFunctions, filter?: string): Promise<INodeListSearchResult> {
				const rows = await zuvoList.call(this, '/v1/templates', {}, false, 100);
				const words = (filter ?? '').toLowerCase();
				return {
					results: rows
						.filter((t) => !words || String(t.name ?? '').toLowerCase().includes(words))
						.map((t) => ({
							name: `${String(t.name ?? t.id)} (${((t.roles as Array<{ label: string }>) ?? []).map((r) => r.label).join(', ')})`,
							value: String(t.id),
						})),
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const push = (json: IDataObject | IDataObject[]) => {
					for (const j of Array.isArray(json) ? json : [json]) out.push({ json: j, pairedItem: { item: i } });
				};

				if (resource === 'signatureRequest' && operation === 'send') {
					const field = this.getNodeParameter('binaryPropertyName', i) as string;
					const meta = this.helpers.assertBinaryData(i, field);
					const data = await this.helpers.getBinaryDataBuffer(i, field);
					if (data.length > 25 * MB) throw new NodeOperationError(this.getNode(), '[413] The PDF is larger than 25 MB.', { itemIndex: i });
					const title = String(this.getNodeParameter('title', i)).trim();
					if (!title) throw new NodeOperationError(this.getNode(), 'Give the request a title.', { itemIndex: i });
					const signers = peopleOf.call(this, this.getNodeParameter('signers', i, {}), 'signer', i);
					if (!signers.length) throw new NodeOperationError(this.getNode(), 'Add at least one signer.', { itemIndex: i });
					const cc = peopleOf.call(this, this.getNodeParameter('copyTo', i, {}), 'person who gets a copy', i);
					const extra = this.getNodeParameter('additionalFields', i, {}) as { fileName?: string; message?: string; inOrder?: boolean; externalId?: string };
					const json: IDataObject = {
						title: title.slice(0, 150),
						...(extra.message ? { message: String(extra.message).slice(0, 2000) } : {}),
						...(extra.externalId ? { external_id: String(extra.externalId).slice(0, 100) } : {}),
						...(extra.inOrder ? { sequential: true } : {}),
						recipients: [
							...signers.map((p, n) => ({ ...p, role: 'signer', ...(extra.inOrder ? { order: n + 1 } : {}) })),
							...cc.map((p) => ({ ...p, role: 'cc' })),
						],
						auto_fields: 'last_page',
						send: true,
					};
					const m = multipart(safeFileName(extra.fileName || meta.fileName, 'document.pdf'), data, json);
					push(await zuvoRequest.call(this, 'POST', '/v1/envelopes', { body: m.body, headers: { 'Content-Type': m.contentType }, itemIndex: i }));
				} else if (resource === 'signatureRequest' && operation === 'sendFromTemplate') {
					const id = checkId.call(this, locatorValue.call(this, 'templateId', i), 'tpl', 'template', i);
					const list = peopleOf.call(this, this.getNodeParameter('roles', i, {}), 'person', i);
					if (!list.length) throw new NodeOperationError(this.getNode(), 'Add one person for each role of the template.', { itemIndex: i });
					const extra = this.getNodeParameter('templateFields', i, {}) as { title?: string; externalId?: string };
					// Roles the template fills itself take no person (null); the people given fill the others in order.
					const tpl = (await zuvoRequest.call(this, 'GET', `/v1/templates/${id}`, { itemIndex: i })) as unknown as { roles?: Array<{ label: string; fixed: boolean }> };
					const open = (tpl.roles ?? []).filter((r) => !r.fixed);
					if (open.length !== list.length) {
						throw new NodeOperationError(this.getNode(), `This template needs ${open.length} ${open.length === 1 ? 'person' : 'people'}: ${open.map((r) => r.label).join(', ')}.`, { itemIndex: i });
					}
					let next = 0;
					const body: IDataObject = {
						people: (tpl.roles ?? []).map((r) => (r.fixed ? null : list[next++])),
						...(extra.title ? { title: String(extra.title).slice(0, 150) } : {}),
						...(extra.externalId ? { external_id: String(extra.externalId).slice(0, 100) } : {}),
					};
					push(await zuvoRequest.call(this, 'POST', `/v1/templates/${id}/send`, { body, itemIndex: i }));
				} else if (resource === 'signatureRequest' && operation === 'get') {
					const id = checkId.call(this, locatorValue.call(this, 'requestId', i), 'env', 'signature request', i);
					push(await zuvoRequest.call(this, 'GET', `/v1/envelopes/${id}`, { itemIndex: i }));
				} else if (resource === 'signatureRequest' && operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					const limit = returnAll ? 0 : (this.getNodeParameter('limit', i) as number);
					const f = this.getNodeParameter('filters', i, {}) as { status?: string; externalId?: string; createdAfter?: string };
					const qs: IDataObject = {
						...(f.status ? { status: f.status } : {}),
						...(f.externalId ? { external_id: String(f.externalId).slice(0, 100) } : {}),
						...(f.createdAfter ? { created_after: new Date(f.createdAfter).toISOString() } : {}),
					};
					push(await zuvoList.call(this, '/v1/envelopes', qs, returnAll, limit, i));
				} else if (resource === 'signatureRequest' && operation === 'remind') {
					const id = checkId.call(this, locatorValue.call(this, 'requestId', i), 'env', 'signature request', i);
					push(await zuvoRequest.call(this, 'POST', `/v1/envelopes/${id}/remind`, { body: {}, itemIndex: i }));
				} else if (resource === 'signatureRequest' && operation === 'cancel') {
					const id = checkId.call(this, locatorValue.call(this, 'requestId', i), 'env', 'signature request', i);
					const reason = String(this.getNodeParameter('reason', i, '') ?? '').slice(0, 500);
					push(await zuvoRequest.call(this, 'POST', `/v1/envelopes/${id}/void`, { body: reason ? { reason } : {}, itemIndex: i }));
				} else if (resource === 'signatureRequest' && operation === 'download') {
					const id = checkId.call(this, locatorValue.call(this, 'requestId', i), 'env', 'signature request', i);
					const file = this.getNodeParameter('file', i) as string;
					const field = this.getNodeParameter('outputBinaryField', i) as string;
					const res = (await zuvoRequest.call(this, 'GET', `/v1/envelopes/${id}/download`, { qs: { file }, file: true, itemIndex: i })) as unknown as { body: ArrayBuffer | Buffer; headers: Record<string, string> };
					const buf = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.body);
					const named = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(res.headers?.['content-disposition'] ?? '')?.[1];
					const fileName = safeFileName(named ? decodeURIComponent(named) : '', `${id}-${file}.pdf`);
					const binary = await this.helpers.prepareBinaryData(buf, fileName, 'application/pdf');
					out.push({ json: { request_id: id, file, file_name: fileName, size: buf.length }, binary: { [field]: binary }, pairedItem: { item: i } });
				} else if (resource === 'template' && operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					const limit = returnAll ? 0 : (this.getNodeParameter('limit', i) as number);
					push(await zuvoList.call(this, '/v1/templates', {}, returnAll, limit, i));
				} else if (resource === 'document' && operation === 'verify') {
					const field = this.getNodeParameter('binaryPropertyName', i) as string;
					const meta = this.helpers.assertBinaryData(i, field);
					const data = await this.helpers.getBinaryDataBuffer(i, field);
					if (data.length > 5 * MB) throw new NodeOperationError(this.getNode(), '[413] The file is larger than 5 MB. Check larger files on zuvosign.com/verify.', { itemIndex: i });
					const body = { file_name: safeFileName(meta.fileName, 'document.pdf'), content_base64: data.toString('base64') };
					push(await zuvoRequest.call(this, 'POST', '/v1/verify', { body, itemIndex: i }));
				} else {
					throw new NodeOperationError(this.getNode(), `The operation "${operation}" is not known for "${resource}".`, { itemIndex: i });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// Our own errors already carry the HTTP status and ZuvoSign's sentence; anything else is wrapped.
				const known = error instanceof NodeApiError || error instanceof NodeOperationError ? error : null;
				if (known) throw known;
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}
