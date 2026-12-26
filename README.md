# n8n-nodes-zuvosign

This is an n8n community node. It lets you use [ZuvoSign](https://zuvosign.com) in your n8n workflows.

ZuvoSign is an e-signature service: send PDFs for signature, sign them yourself, and check any signed PDF. With this
node you can send a PDF from any earlier step for signature, send a saved template, follow each request, download the
signed PDF and its certificate of completion, and check the signatures in a PDF. The ZuvoSign Trigger starts a workflow
when a request is sent, viewed, signed, completed, declined, cancelled or expired.

ZuvoSign gives solo businesses and freelancers free unlimited eSign (fair use applies), and gives developers an
eSignature API. Signers need no account.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Compatibility](#compatibility) · [Usage](#usage) · [Resources](#resources)

![Connecting n8n to ZuvoSign: the page names your own n8n server](docs/connect-n8n.png)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community
nodes documentation. In short: **Settings > Community Nodes > Install**, then enter `n8n-nodes-zuvosign`.

## Operations

**Signature Request**

| Operation | What it does |
|---|---|
| Send PDF | Sends the PDF in an input binary field to one or more people to sign, by email, in your name. A signature box and a date for each signer go at the bottom of the last page. Optional: people who get a copy, a message, signing in order, your own reference. |
| Send From Template | Sends one of your saved templates. Give one person for each open role, in the template's role order; roles the template fills itself are left to it. |
| Get | One request with its people and where each of them is. |
| Get Many | Your requests, newest first. Filter by status, by your reference, or by the date made. |
| Send Reminder | Emails a reminder to everyone whose turn it is to sign. |
| Cancel | Stops a request that is still out for signature. The signing links stop working and the signers are told. |
| Download File | The signed PDF, the original PDF or the certificate of completion, as a binary field. |

**Template**: Get Many lists your templates with their roles.

**Document**: Verify checks every signature in a PDF or `.p7m` file (up to 5 MB) and returns the full report. The file is
not kept.

Every operation returns ZuvoSign's whole answer, so later steps can use any field.

**ZuvoSign Trigger**: choose the events. When the workflow is activated, n8n gives ZuvoSign its webhook address; when it
is deactivated, the address is removed. Each delivery is checked against its own secret and must be less than 5
minutes old; then the request is read again from ZuvoSign and added to the output.

**As an AI agent tool**: the ZuvoSign node can be connected to the AI Agent node as a tool. Sending emails real people,
so tell the agent to ask you before it sends.

## Credentials

Choose one in the node's **Authentication** field.

**OAuth2 (recommended)**: create a **ZuvoSign OAuth2 API** credential and press **Connect my account**. Sign in to
ZuvoSign, check the server name on the page (your own n8n's address, or n8n for n8n Cloud), and choose **Allow**.
There is nothing to copy. You can remove the connection at any time in ZuvoSign under **Settings > Connected apps**.

**API key**: in ZuvoSign, open **Developers > API keys** and make a key. A test key (`zs_test_...`) sends nothing to
real people; a live key (`zs_live_...`) does. Give the key the read, files, write and send permissions, and webhooks for the
trigger. Paste it into a **ZuvoSign API** credential; n8n checks it right away.

## Compatibility

Built and tested with n8n node API version 1 and `n8n-workflow` 3.x, on Node.js 20.15 or later. The trigger needs an
n8n that ZuvoSign can reach over https (n8n Cloud, or your own n8n with a public https address).

## Usage

- **Send a contract when a deal is won**: CRM trigger, then a step that makes or fetches the PDF, then ZuvoSign Send
  PDF with the customer as signer and your reference as the deal number.
- **File signed documents**: ZuvoSign Trigger on Request Completed, then Download File (Signed PDF), then save it to
  your storage.
- **Chase slow signers**: a schedule, ZuvoSign Get Many with the status Out for Signature, then Send Reminder.

An example workflow to import is in [examples/file-signed-contracts.json](examples/file-signed-contracts.json): when a
request is completed, it downloads the signed PDF and the certificate of completion; add the step that stores them.

Limits: the plan of your ZuvoSign account applies, as on the website. When ZuvoSign answers 429, the error says how
many seconds to wait. Errors start with the HTTP status, for example `[404] No envelope has that id.`

Legal level: requests sent with ZuvoSign are simple electronic signatures with an audit trail and ZuvoSign's seal.
This node is not legal advice.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [ZuvoSign n8n guide](https://zuvosign.com/developers/docs/n8n)
- [ZuvoSign API reference](https://zuvosign.com/developers/docs)
- Privacy: [zuvosign.com/legal/privacy](https://zuvosign.com/legal/privacy) · Terms: [zuvosign.com/legal/terms](https://zuvosign.com/legal/terms) · Support: hello@zuvosign.com

## Version history

See [CHANGELOG.md](CHANGELOG.md).

## Licence

MIT (see [LICENSE.md](LICENSE.md)). The ZuvoSign name and logo are not covered by it.
