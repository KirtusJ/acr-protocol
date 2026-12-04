# Adversarial Claim Review

[![White directional lines cross the Rodrick-red ACR field](branding/library/colour/acr-page-colour/high.png)](https://kirtusj.github.io/scarlett/acr/)

Adversarial Claim Review (ACR) v1.0.0 defines how people and AI systems examine a claim under a commission. An assistant can develop an argument or test an objection. The assessor identifies the evidence actually checked, records the finding and its limits, and passes it to the designated decision owner. The protocol can be used independently of Scarlett. [ACR with AI reviewers](https://kirtusj.github.io/scarlett/acr/#ai)

The [Relay Newswire incident desk](https://kirtusj.github.io/acr-protocol/relay/) demonstrates the protocol inside Scarlett Core. A human editor directs two AI reviewers, compares two builds and records whether the handoff can proceed. The [principal’s briefing](https://kirtusj.github.io/acr-protocol/relay/briefing.html) identifies the evidence and limits of this fictional exercise.

The [placement map](publications/acr/evidence/pm-2-placements.csv) and [check register](publications/acr/evidence/ir-7-checks.csv) reproduce the evidence in the fictional West Hall commission. Both CSV files preserve the row identifiers and evidence cutoff.

The [Figure 6 case on the Scarlett website](https://kirtusj.github.io/scarlett/scarlett/claim-review/) follows a catalogue claim from the register entry to the editor responsible for release. The [Scarlett module catalogue](https://kirtusj.github.io/scarlett/scarlett/technology/) identifies the discipline-specific methods available to a commission.

A six-digit address on an overview page leads to its [printed-copy record](https://kirtusj.github.io/scarlett/p/), which identifies the cited PDF, its publication status and any notices. The section links on that record open the cited PDF at its printed page number. To identify a saved file by its contents, use the [PDF checker](https://kirtusj.github.io/scarlett/verify/).

The [West Hall packet desk](https://kirtusj.github.io/acr-protocol/#west-hall) lets a reader examine the catalogue proof, cite the source rows and download a finding for the release editor. Three practice packets vary the photograph or the evidence available. For a short explanation of the editor’s decision, [read the worked case](https://kirtusj.github.io/acr-protocol/worked-case/). For an unaided review, send the [partial-register evidence sheet](https://kirtusj.github.io/acr-protocol/cases/wh-02/). It contains the commission and its source rows. Feedback is available separately in the guided assessment. The [facilitator guide](https://kirtusj.github.io/acr-protocol/reader-study/) includes an unfamiliar transfer task for testing comprehension. The [standalone site files](docs/) include the original reviewer packets.

The [publication reading exercise](https://kirtusj.github.io/scarlett/design-system/reader-evaluation/) provides participant tasks and observer worksheets for testing how readers use the published evidence.

The current overview records include a downloadable HTML copy with its original illustrations and tables. West Hall finding and decision citations work offline, and the saved HTML includes the two source registers as CSV files. The ACR overview identifies its document type and protocol version above the cover title. Enter the six-digit code and page number from a loose overview sheet to [open the cited page](https://kirtusj.github.io/scarlett/p/#find-page). The [printed overview copy index](https://kirtusj.github.io/scarlett/publications/documents/printed-copies/) identifies the PDF and page associated with a six-digit footer code. The [Colour overview collection](https://kirtusj.github.io/scarlett/publications/documents/collections/colour-overviews.zip) and [Bas-relief overview collection](https://kirtusj.github.io/scarlett/publications/documents/collections/bas-relief-overviews.zip) also include this index for offline use.

In the [Relay Newswire incident review](https://kirtusj.github.io/acr-protocol/relay/), a human principal leads two directors through a React display defect using Scarlett Core alone. The [decision brief](https://kirtusj.github.io/acr-protocol/relay/briefing.html) explains what the boot receipts, browser replay and final handoff establish. The [offline workbench](https://kirtusj.github.io/acr-protocol/relay/relay-workbench.zip) includes the evidence and receipt validator.

The six specialist [case studies](https://kirtusj.github.io/acr-protocol/#specialists) illustrate separate disciplines. West Hall uses Scarlett Core and Science to examine recorded observations. In the [North Quay file handoff](https://kirtusj.github.io/acr-protocol/north-quay/), Scarlett Core and Cryptography connect a byte-level comparison to a publisher’s deposit record. Each North Quay packet includes an answer-free worksheet for calculating the digest of a local copy and recording the reviewer’s finding offline.

In the [Alder Span inspection](https://kirtusj.github.io/acr-protocol/alder-span/), Scarlett Core and Engineering trace a bridge joint requirement to three recorded openings. The [executive briefing](https://kirtusj.github.io/acr-protocol/alder-span/briefing.html) explains why an apparently acceptable reading can leave the report unresolved.

The [Meridian review window](https://kirtusj.github.io/acr-protocol/meridian/) pairs Scarlett Core with Mathematics. An editor can test a proposed assignment, identify a group with too few reviewers, and establish which pending eligibility decision changes the conclusion. The [worked briefing](https://kirtusj.github.io/acr-protocol/meridian/briefing.html) gives the evidence for each finding.

The [Fenwick dispatch inspection](https://kirtusj.github.io/acr-protocol/fenwick/) applies Scarlett Core and Quality Assurance to a corrective-action trial. The [quality manager’s briefing](https://kirtusj.github.io/acr-protocol/fenwick/briefing.html) distinguishes a correct reprint from evidence that the underlying process produced the right label.

[Linden Service Centre](https://kirtusj.github.io/acr-protocol/linden/) applies Scarlett Core and Statistics to a service-performance claim. The [director’s briefing](https://kirtusj.github.io/acr-protocol/linden/briefing.html) distinguishes the rate on the work received from a comparison at a fixed workload mix and shows how many missing outcomes would change the finding.

## Materials for an AI review exercise

Issue one [West Hall packet](https://kirtusj.github.io/scarlett/publications/acr/evaluation/west-hall/) to the reviewer. Preserve the original response before opening the [assessor worksheet](https://kirtusj.github.io/scarlett/publications/acr/evaluation/west-hall/worksheet.html). The worksheet checks the disposition and row citations. The assessor records judgments on reasoning, scope and release authority. The [completed example](https://kirtusj.github.io/scarlett/publications/acr/evaluation/west-hall/wh-03-worked-assessment.json) pairs three matching record checks with a missed authority criterion. The three reviewer packets and the assessor worksheet can be used offline.

## Protocol publications and governing text

| Publication | Purpose |
| --- | --- |
| [Protocol overview](https://kirtusj.github.io/scarlett/publications/acr/) | Follow a commission from the initial claim through evidence, finding and decision authority. |
| [Implementation specification](https://kirtusj.github.io/scarlett/publications/acr/specification/) | Inspect the acceptance criteria, worked tests and their relationship to the governing Core clauses. |
| [Governing ACR Core specification](method/MODULES/01_Core/SOURCE/Specification.md) | Consult the controlling method for an applicable obligation or exception. |

## Using ACR within Scarlett

Organizations can use ACR independently. Scarlett relies on it for claim review across all three audiences. Within Scarlett, reviewers can draw on specialist modules when the claim calls for them. For example, Statistics supplies the criteria for evaluating the denominator behind a reported rate. The commission still defines the scope, and the designated decision owner retains authority to act. [Scarlett publications and specialist modules](https://github.com/KirtusJ/scarlett)

## Printed protocol and publication identity

The protocol overview and its specification are available in red and white and in neutral bas-relief. Both treatments carry the same passages and page references. [Choose an ACR PDF](https://kirtusj.github.io/scarlett/publications/documents/#acr) · [Review commission templates](https://kirtusj.github.io/scarlett/design-system/templates/) · [ACR publication artwork](https://kirtusj.github.io/scarlett/design-system/module-covers/#acr)

For a paper check, transcribe the object, intended use and recorded words from one row of the page 4 register. The [office-printer proof record](https://kirtusj.github.io/scarlett/design-system/print-proof/) keeps the page selection, printer settings and observed result together.

## Publication records and reference materials

A permanent record identifies the deposited PDF and lists notices that apply to its digest. This [example from the protocol overview](https://kirtusj.github.io/scarlett/records/deposit/58aa2345d4e3dd98c970b81d23e69f8298bb4b242b83023542a14c0a8a65f943/#file-58aa2345d4e3dd98c970b81d23e69f8298bb4b242b83023542a14c0a8a65f943) links directly to the affected file’s reading advisory.

Use a printed section reference to recover its passage, or identify a complete saved PDF by its contents. Publication notices describe the affected material and the scope of a correction. [Printed reference index](https://kirtusj.github.io/scarlett/publications/documents/requirements/) · [Identify a saved PDF](https://kirtusj.github.io/scarlett/verify/) · [Publication notices](https://kirtusj.github.io/scarlett/corrections/) · [Design system](https://kirtusj.github.io/scarlett/design-system/)

The ACR printed references can be recovered from a loose sheet or from the index included in either complete PDF collection. Each collection includes a local file checker and a SHA-256 inventory. The [governing ACR sources](https://kirtusj.github.io/scarlett/publications/documents/#governing-sources) are included in the `acr-method/` directory with their descriptor, rights notice and source checksums. The [Core clause reader](https://kirtusj.github.io/scarlett/publications/acr/core-clauses/) opens the provisions on authority, adoption and scope by section number. If a citation supplies only a checksum, [look up the recorded digest](https://kirtusj.github.io/scarlett/verify/#citation) to find the publication and its notices. [Find a printed section or exhibit row](https://kirtusj.github.io/scarlett/design-system/section-finder/) · [Download the indexed collections](https://kirtusj.github.io/scarlett/publications/documents/#collections)

## Repository copies and evaluation evidence

The publication catalogues below provide the protocol overview and implementation specification for each print treatment. The [evaluation programme](https://kirtusj.github.io/scarlett/publications/acr/evaluation/) describes the proposed comparison and the limits of the available evidence.

The governing text and conditional supplements carry the [ACR source notice](method/NOTICE.md). The Scarlett module library provides the complete associated method texts and the editorial applications for each discipline. [Module source correspondence](https://kirtusj.github.io/scarlett/publications/scarlett/method/)

[ACR artwork and LinkedIn exports](branding/library/README.md) · [Shared visual library](https://kirtusj.github.io/scarlett/design-system/identity/)

The [publication design system](https://kirtusj.github.io/scarlett/design-system/#saved-pdf-navigation) describes document titles, bookmarks and the identification of saved copies.

## Publication and artwork catalogues

- [Colour publications](publications/colour/README.md) · [Colour artwork](branding/library/colour/README.md)
- [Bas-relief publications](publications/bas-relief/README.md) · [Bas-relief artwork](branding/library/bas-relief/README.md)

## Licensing, terms and correspondence

The [reading permissions](https://kirtusj.github.io/scarlett/scarlett/legal/#personal-reading-copies) distinguish using a public reference, applying Scarlett Personal, and undertaking organizational work. Both complete PDF collections include the written terms for offline consultation.

[Repository licence](LICENSE.md) · [Terms and conditions](legal/TERMS.md) · [Privacy and contact](legal/PRIVACY.md)
