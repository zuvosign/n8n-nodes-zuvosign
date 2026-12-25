import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * Connect with ZuvoSign: OAuth 2 with PKCE (S256). ZuvoSign registered this package as a public client, so there is
 * nothing to copy: press Connect, sign in to ZuvoSign, check the server name it shows, and choose Allow. The client
 * id below is public by design (no secret exists for it); the tokens n8n receives work only on the developer API.
 */
export class ZuvoSignOAuth2Api implements ICredentialType {
	name = 'zuvoSignOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'ZuvoSign OAuth2 API';

	icon: Icon = { light: 'file:../icons/zuvosign.svg', dark: 'file:../icons/zuvosign.dark.svg' };

	documentationUrl = 'https://zuvosign.com/developers/docs/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'Grant Type',
			name: 'grantType',
			type: 'hidden',
			default: 'pkce',
		},
		{
			displayName: 'Authorization URL',
			name: 'authUrl',
			type: 'hidden',
			default: 'https://api.zuvosign.com/oauth/authorize',
			required: true,
		},
		{
			displayName: 'Access Token URL',
			name: 'accessTokenUrl',
			type: 'hidden',
			default: 'https://api.zuvosign.com/oauth/token',
			required: true,
		},
		{
			displayName: 'Client ID',
			name: 'clientId',
			type: 'hidden',
			default: 'n8n-nodes-zuvosign',
		},
		{
			displayName: 'Client Secret',
			name: 'clientSecret',
			type: 'hidden',
			typeOptions: { password: true },
			default: '',
		},
		{
			displayName: 'Scope',
			name: 'scope',
			type: 'hidden',
			default: 'requests:read requests:files requests:send templates:read verify events',
		},
		{
			displayName: 'Auth URI Query Parameters',
			name: 'authQueryParameters',
			type: 'hidden',
			default: '',
		},
		{
			displayName: 'Authentication',
			name: 'authentication',
			type: 'hidden',
			default: 'body',
		},
	];
}
