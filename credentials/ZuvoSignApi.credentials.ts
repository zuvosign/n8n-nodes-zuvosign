import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

/**
 * A ZuvoSign developer API key (Developers > API keys on zuvosign.com). Test keys start with zs_test_, live keys with
 * zs_live_. The key is sent only to https://api.zuvosign.com, in the Authorization header.
 */
export class ZuvoSignApi implements ICredentialType {
	name = 'zuvoSignApi';

	displayName = 'ZuvoSign API';

	icon: Icon = { light: 'file:../icons/zuvosign.svg', dark: 'file:../icons/zuvosign.dark.svg' };

	documentationUrl = 'https://zuvosign.com/developers/docs/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'An API key from Developers on zuvosign.com. A test key (zs_test_) sends nothing to real people; a live key (zs_live_) does. Give it the read, files, write and send permissions, and webhooks for the trigger.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.zuvosign.com',
			url: '/v1/usage',
			method: 'GET',
		},
	};
}
