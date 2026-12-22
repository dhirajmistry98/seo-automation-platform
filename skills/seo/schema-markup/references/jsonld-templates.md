# JSON-LD templates

Organization:
```json
{"@context":"https://schema.org","@type":"Organization","name":"","url":"","logo":"","sameAs":[]}
```
FAQPage:
```json
{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"","acceptedAnswer":{"@type":"Answer","text":""}}]}
```
LocalBusiness adds `address` (PostalAddress), `telephone`, `openingHoursSpecification`.
Only mark up content that is visible on the page.
