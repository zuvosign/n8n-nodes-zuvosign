import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

/** Every call goes here and nowhere else. */
export const API_BASE = 'https://api.zuvosign.com';
export const USER_AGENT = 'n8n-nodes-zuvosign/0.1.0 (+https://zuvosign.com)';

type Ctx = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

export interface CallOptions {
	qs?: IDataObject;
	body?: IDataObject | Buffer;
	headers?: Record<string, string>;
	/** The answer is a file: a Buffer and its headers come back. */
	file?: boolean;
	itemIndex?: number;
}

/** The credential the node is set to use (API key by default). */
export function credentialType(this: Ctx, itemIndex = 0): 'zuvoSignApi' | 'zuvoSignOAuth2Api' {
	let auth: unknown = 'apiKey';
	try {
		auth = (this as IExecuteFunctions).getNodeParameter('authentication', itemIndex, 'apiKey');
	} catch {
		auth = 'apiKey';
	}
	return auth === 'oAuth2' ? 'zuvoSignOAuth2Api' : 'zuvoSignApi';
}

/** IDs are checked here so nothing but an ID ever goes into a path. */
export function checkId(this: Ctx, value: unknown, prefix: 'env' | 'tpl' | 'whe', what: string, itemIndex = 0): string {
	const v = String(value ?? '').trim();
	if (!new RegExp(`^${prefix}_[0-9a-f]{32}$`).test(v)) {
		throw new NodeApiError(this.getNode(), { message: `[400] That ${what} ID is not valid. It starts with ${prefix}_.` } as JsonObject, {
			itemIndex,
			message: `[400] That ${what} ID is not valid. It starts with ${prefix}_.`,
		});
	}
	return v;
}

/**
 * One call to the ZuvoSign API with the node's credential. Errors start with the HTTP status and carry ZuvoSign's own
 * sentence, for example "[404] No envelope has that id.". A 429 says how long to wait.
 */
export async function zuvoRequest(this: Ctx, method: IHttpRequestMethods, path: string, opts: CallOptions = {}): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${API_BASE}${path}`,
		qs: opts.qs,
		body: opts.body,
		headers: { 'User-Agent': USER_AGENT, Accept: opts.file ? 'application/pdf, application/zip' : 'application/json', ...(opts.headers ?? {}) },
		json: !opts.file && !Buffer.isBuffer(opts.body),
		...(opts.file ? { encoding: 'arraybuffer' as const, returnFullResponse: true } : {}),
		timeout: 120_000,
	};
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(this, credentialType.call(this, opts.itemIndex ?? 0), options)) as IDataObject;
	} catch (error) {
		throw apiError.call(this, error, opts.itemIndex);
	}
}

function apiError(this: Ctx, error: unknown, itemIndex?: number): NodeApiError {
	const e = error as { httpCode?: string; response?: { status?: number; headers?: Record<string, string>; data?: unknown }; status?: number; cause?: { response?: { status?: number; data?: unknown; headers?: Record<string, string> } } };
	const res = e.response ?? e.cause?.response;
	const status = Number(res?.status ?? e.status ?? e.httpCode ?? 0) || 500;
	let data: unknown = res?.data;
	if (Buffer.isBuffer(data)) {
		try {
			data = JSON.parse(data.toString('utf8'));
		} catch {
			data = undefined;
		}
	} else if (typeof data === 'string') {
		try {
			data = JSON.parse(data);
		} catch {
			/* not JSON */
		}
	}
	const body = (data && typeof data === 'object' ? data : {}) as { error?: { code?: string; message?: string; request_id?: string } | string; error_description?: string };
	const inner = typeof body.error === 'object' && body.error ? body.error : { code: typeof body.error === 'string' ? body.error : undefined, message: body.error_description };
	let message = inner.message || (status === 401 ? 'The ZuvoSign credential was refused. Check the API key, or connect again.' : 'ZuvoSign could not do that. Please try again.');
	if (status === 429) {
		const wait = Number(res?.headers?.['retry-after'] ?? 60) || 60;
		message = `${message} Wait ${wait} seconds and try again.`;
	}
	const text = `[${status}] ${message}`;
	return new NodeApiError(this.getNode(), { message: text, code: inner.code ?? null, request_id: inner.request_id ?? null } as JsonObject, {
		message: text,
		description: inner.code ? `ZuvoSign error code: ${inner.code}` : undefined,
		httpCode: String(status),
		itemIndex,
	});
}

/** Every page of a list, or the first `limit` items. */
export async function zuvoList(this: Ctx, path: string, qs: IDataObject, returnAll: boolean, limit: number, itemIndex = 0): Promise<IDataObject[]> {
	const out: IDataObject[] = [];
	let cursor: string | undefined;
	do {
		const page = (await zuvoRequest.call(this, 'GET', path, { qs: { ...qs, limit: returnAll ? 100 : Math.min(100, Math.max(1, limit - out.length)), ...(cursor ? { cursor } : {}) }, itemIndex })) as unknown as {
			data?: IDataObject[];
			has_more?: boolean;
			next_cursor?: string | null;
		};
		out.push(...(page.data ?? []));
		cursor = page.has_more && page.next_cursor ? page.next_cursor : undefined;
	} while (cursor && (returnAll || out.length < limit));
	return returnAll ? out : out.slice(0, limit);
}

/** One file part and one JSON part, as POST /v1/envelopes takes them. */
export function multipart(fileName: string, data: Buffer, json: IDataObject): { body: Buffer; contentType: string } {
	const boundary = `zuvo${randomBytes(12).toString('hex')}`;
	const safe = String(fileName || 'document.pdf').replace(/["\r\n\\]/g, '_').slice(0, 120);
	const body = Buffer.concat([
		Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safe}"\r\nContent-Type: application/pdf\r\n\r\n`, 'utf8'),
		data,
		Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="data"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(json)}\r\n--${boundary}--\r\n`, 'utf8'),
	]);
	return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

/**
 * A webhook from ZuvoSign is genuine only with a v1 signature of "<t>.<body>" under the endpoint's secret, made less
 * than 5 minutes ago (the rule in ZuvoSign's API reference).
 */
export function verifySignature(secret: string | undefined, body: string, header: unknown, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
	if (!secret || typeof header !== 'string' || typeof body !== 'string') return false;
	const parts = header.split(',').map((p) => p.trim().split('='));
	const t = Number((parts.find(([k]) => k === 't') ?? [])[1]);
	if (!Number.isFinite(t) || Math.abs(nowSeconds - t) > 300) return false;
	const want = Buffer.from(createHmac('sha256', secret).update(`${t}.${body}`).digest('hex'));
	return parts.some(([k, v]) => k === 'v1' && typeof v === 'string' && Buffer.byteLength(v) === want.length && timingSafeEqual(Buffer.from(v), want));
}

/** A safe file name for a download: letters, digits, spaces, dots and dashes, at most 120 characters. */
export function safeFileName(name: unknown, fallback: string): string {
	const s = String(name ?? '')
		.replace(/[^\w .()-]+/g, '')
		.replace(/^\.+/, '')
		.trim()
		.slice(0, 120);
	return s || fallback;
}
