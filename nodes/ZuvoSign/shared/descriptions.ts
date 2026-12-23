import type { INodeProperties } from 'n8n-workflow';

const show = (resource: string, operation: string[]) => ({ show: { resource: [resource], operation } });

export const requestLocator = (operations: string[]): INodeProperties => ({
	displayName: 'Signature Request',
	name: 'requestId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The signature request to use',
	displayOptions: show('signatureRequest', operations),
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a signature request...',
			typeOptions: { searchListMethod: 'searchRequests', searchable: true },
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. env_5b1d9c0e7a2f4c6b8d3e1f0a9b7c5d2e',
			validation: [
				{
					type: 'regex',
					properties: { regex: '^env_[0-9a-f]{32}$', errorMessage: 'A signature request ID starts with env_ and has 32 more letters and digits' },
				},
			],
		},
	],
});

const people = (name: string, displayName: string, operations: string[], required: boolean, description: string): INodeProperties => ({
	displayName,
	name,
	type: 'fixedCollection',
	placeholder: 'Add Person',
	typeOptions: { multipleValues: true },
	default: {},
	required,
	description,
	displayOptions: show('signatureRequest', operations),
	options: [
		{
			displayName: 'Person',
			name: 'person',
			values: [
				{ displayName: 'Name', name: 'name', type: 'string', default: '', required: true, placeholder: 'e.g. Lena Ortiz', description: 'The person’s full name, as it appears on the signature' },
				{ displayName: 'Email', name: 'email', type: 'string', placeholder: 'name@email.com', default: '', required: true, description: 'Where the person gets their own signing link' },
			],
		},
	],
});

export const requestOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['signatureRequest'] } },
	options: [
		{ name: 'Cancel', value: 'cancel', action: 'Cancel a signature request', description: 'Stop a request that is still out for signature' },
		{ name: 'Download File', value: 'download', action: 'Download a file of a signature request', description: 'Get the signed PDF, the original or the certificate of completion as a file' },
		{ name: 'Get', value: 'get', action: 'Get a signature request', description: 'Get one request with its people and their status' },
		{ name: 'Get Many', value: 'getAll', action: 'Get many signature requests', description: 'List your requests, newest first' },
		{ name: 'Send From Template', value: 'sendFromTemplate', action: 'Send a template for signature', description: 'Send one of your saved templates to the people who fill its roles' },
		{ name: 'Send PDF', value: 'send', action: 'Send a PDF for signature', description: 'Send a PDF from an earlier step to people to sign, by email, in your name' },
		{ name: 'Send Reminder', value: 'remind', action: 'Send a reminder for a signature request', description: 'Email a reminder to everyone whose turn it is to sign' },
	],
	default: 'send',
};

export const requestFields: INodeProperties[] = [
	requestLocator(['get', 'remind', 'cancel', 'download']),

	// Send PDF
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the input binary field that holds the PDF',
		description: 'The binary field of the input item with the PDF to sign, up to 25 MB',
		displayOptions: show('signatureRequest', ['send']),
	},
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. Supply agreement',
		description: 'Shown to the signers in the email and on the signing page',
		displayOptions: show('signatureRequest', ['send']),
	},
	people('signers', 'Signers', ['send'], true, 'The people who sign. Each gets their own link. A signature box and a date for each go at the bottom of the last page.'),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('signatureRequest', ['send']),
		options: [
			{ displayName: 'File Name', name: 'fileName', type: 'string', default: '', description: 'The name signers see for the file. Default: the input file’s own name.' },
			{ displayName: 'Message', name: 'message', type: 'string', typeOptions: { rows: 3 }, default: '', description: 'A short note shown in the invitation, up to 2,000 characters' },
			{ displayName: 'Sign in Order', name: 'inOrder', type: 'boolean', default: false, description: 'Whether each signer gets the document only after the one before has signed' },
			{ displayName: 'Your Reference', name: 'externalId', type: 'string', default: '', description: 'Your own reference, up to 100 characters. Get Many can find the request by it later.' },
		],
	},
	people('copyTo', 'Copy To', ['send'], false, 'People who get a copy of the signed PDF but do not sign. Optional.'),

	// Send from template
	{
		displayName: 'Template',
		name: 'templateId',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description: 'One of your saved templates. Make templates on zuvosign.com.',
		displayOptions: show('signatureRequest', ['sendFromTemplate']),
		modes: [
			{ displayName: 'From List', name: 'list', type: 'list', placeholder: 'Select a template...', typeOptions: { searchListMethod: 'searchTemplates', searchable: true } },
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. tpl_2a4c6e8f0b1d3f5a7c9e1b3d5f7a9c0e',
				validation: [{ type: 'regex', properties: { regex: '^tpl_[0-9a-f]{32}$', errorMessage: 'A template ID starts with tpl_ and has 32 more letters and digits' } }],
			},
		],
	},
	people('roles', 'People', ['sendFromTemplate'], true, 'One person for each role of the template, in the template’s role order'),
	{
		displayName: 'Additional Fields',
		name: 'templateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('signatureRequest', ['sendFromTemplate']),
		options: [
			{ displayName: 'Title', name: 'title', type: 'string', default: '', description: 'The title signers see. Default: the template’s own title.' },
			{ displayName: 'Your Reference', name: 'externalId', type: 'string', default: '', description: 'Your own reference, up to 100 characters' },
		],
	},

	// Cancel
	{
		displayName: 'Reason',
		name: 'reason',
		type: 'string',
		default: '',
		description: 'Shown to the signers. Optional.',
		displayOptions: show('signatureRequest', ['cancel']),
	},

	// Download
	{
		displayName: 'File',
		name: 'file',
		type: 'options',
		default: 'signed',
		description: 'Which file to download',
		displayOptions: show('signatureRequest', ['download']),
		options: [
			{ name: 'Signed PDF', value: 'signed', description: 'The finished document with every signature and our seal (only when the request is completed)' },
			{ name: 'Certificate of Completion', value: 'audit_trail', description: 'The audit trail: who did what and when' },
			{ name: 'Original PDF', value: 'original', description: 'The PDF as it was sent' },
		],
	},
	{
		displayName: 'Put Output File in Field',
		name: 'outputBinaryField',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the output binary field to put the file in',
		displayOptions: show('signatureRequest', ['download']),
	},

	// Get many
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: show('signatureRequest', ['getAll']),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['signatureRequest'], operation: ['getAll'], returnAll: [false] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('signatureRequest', ['getAll']),
		options: [
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: 'sent',
				options: [
					{ name: 'Cancelled', value: 'voided' },
					{ name: 'Completed', value: 'completed' },
					{ name: 'Declined', value: 'declined' },
					{ name: 'Draft', value: 'draft' },
					{ name: 'Expired', value: 'expired' },
					{ name: 'Out for Signature', value: 'sent' },
				],
			},
			{ displayName: 'Your Reference', name: 'externalId', type: 'string', default: '', description: 'Only requests sent with this reference' },
			{ displayName: 'Created After', name: 'createdAfter', type: 'dateTime', default: '', description: 'Only requests made after this moment' },
		],
	},
];

export const templateOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['template'] } },
	options: [{ name: 'Get Many', value: 'getAll', action: 'Get many templates', description: 'List your saved templates with their roles' }],
	default: 'getAll',
};

export const templateFields: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['template'], operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['template'], operation: ['getAll'], returnAll: [false] } },
	},
];

export const documentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['document'] } },
	options: [{ name: 'Verify', value: 'verify', action: 'Verify the signatures in a PDF', description: 'Check every signature in a PDF or .p7m file. The file is not kept.' }],
	default: 'verify',
};

export const documentFields: INodeProperties[] = [
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the input binary field that holds the file to check',
		description: 'The binary field of the input item with the signed PDF or .p7m file, up to 5 MB',
		displayOptions: { show: { resource: ['document'], operation: ['verify'] } },
	},
];
