# n8n-nodes-onthisdevice

An [n8n](https://n8n.io) community node that hides personal data and secrets in a text before you send it to an LLM or another service, and restores them in the answer. The work is done inside n8n. The node makes no network requests and needs no account or credential.

It uses the text rules of [onthisdevice.com](https://onthisdevice.com), a site with file and text tools that run in the browser.

```
Your text:         Please call me on +1 415-555-0134 or write to anna.berg@example.com.
What the LLM gets: Please call me on [PHONE_1] or write to [EMAIL_1].
```

## Install

In n8n, open **Settings > Community nodes > Install** and enter `n8n-nodes-onthisdevice`. n8n 3 installs it only with the environment variable `N8N_UNVERIFIED_PACKAGES_ENABLED=true`, until n8n has verified the package. The [n8n guide](https://docs.n8n.io/integrations/community-nodes/installation/) has other ways, and [the page on onthisdevice.com](https://onthisdevice.com/integrations/n8n) has the steps for a first workflow.

## Operations

The node **OnThisDevice Redact** has three operations:

| Operation | Input | Output |
| --- | --- | --- |
| Redact | A text | `text` with labels, `map` from each label to its value, `counts` for each kind |
| Restore | A text and a map | `text` with the original values |
| Find | A text | `findings` (kind, name, value, start, end) and `counts`, with no change to the text |

In one run, equal values get the same label, also in different items. The map of an item has only the labels of that item. Values that differ in upper and lower case get different labels, so Restore returns the exact original text.

Restore finds a label only in its exact form. Tell the model to copy the labels with their brackets, as the example below does.

## Keep the map away from the model

`map` and `findings` contain the original values. Send only `{{ $json.text }}` to the model, and never the full item. Restore reads the map from the Redact step:

```
{{ $('OnThisDevice Redact').item.json.map }}
```

An AI agent cannot use this node as a tool, because the output of a tool goes to the model.

n8n saves the input and the output of each step, so the original text and the map are also in the list of executions. In the settings of the workflow you can turn off **Save successful production executions** and the other two save options.

## What it finds

You choose the kinds under **Additional Options > Kinds of Data**. These are on at first:

- email addresses, phone numbers, usernames, street addresses and postal codes
- payment card numbers and IBANs, both with a check of the check digits
- national ID and passport numbers, and numbers after words such as account, policy or invoice
- birth dates, IP addresses and MAC addresses
- API keys and tokens, private keys, passwords in URLs and configuration lines, and long random strings

Links, internal host names and other dates are off at first.

The rules are patterns, so they can miss a value or hide a harmless one. Test the node with your own texts, and do not use it as your only protection.

### Names

The rules find a name only after a title or a label: "Dr Anna Berg", "Name: Anna Berg". They do not find "I am Anna Berg", and they never find companies, cities or countries. Put these in **Additional Options > Extra Terms**, one on each line. If your workflow knows the customer, use the field: `{{ $json.customer.name }}`. Extra terms get labels such as `[HIDDEN_1]`.

The [text redactor on onthisdevice.com](https://onthisdevice.com/redact-text) also finds names in running text. It uses a language model in the browser, and the node does not include that model.

## Example workflow

[`examples/redact-llm-restore.json`](examples/redact-llm-restore.json) redacts a customer message, lets a model write a reply, and restores the values in it. Copy the content of the file, paste it into an empty n8n workflow and add your OpenAI credential, or connect another chat model.

![The example workflow in the n8n editor](https://raw.githubusercontent.com/zhom/n8n-nodes-onthisdevice/main/examples/redact-llm-restore.png)

## Compatibility

Tested with n8n 1.123.0, 2.50.20 and 3.8.4.

## Star History

<a href="https://gitdebt.com/zhom/n8n-nodes-onthisdevice?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/zhom/n8n-nodes-onthisdevice/chart.svg?theme=dark&animate=1" />
    <img alt="Cumulative GitHub stars for zhom/n8n-nodes-onthisdevice over time" src="https://api.gitdebt.com/api/repos/zhom/n8n-nodes-onthisdevice/chart.svg?theme=light&animate=1" />
  </picture>
</a>

## Contributors

<a href="https://gitdebt.com/zhom/n8n-nodes-onthisdevice?ref=readme">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.gitdebt.com/api/repos/zhom/n8n-nodes-onthisdevice/stats/contributors.svg?theme=dark&animate=1" />
    <img alt="Everyone who has landed commits in zhom/n8n-nodes-onthisdevice, ranked by commit count" src="https://api.gitdebt.com/api/repos/zhom/n8n-nodes-onthisdevice/stats/contributors.svg?theme=light&animate=1" />
  </picture>
</a>

## License

[MIT](LICENSE)
