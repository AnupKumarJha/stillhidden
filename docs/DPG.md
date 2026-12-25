# Digital Public Goods self-assessment

This is the maintainer's preliminary assessment against the [Digital Public Goods Standard](https://www.digitalpublicgoods.net/standard/). It is not a certification.

| Area                           | Evidence and remaining work                                                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Relevance                      | Supports biodiversity data stewardship and the aims of SDG 15. No measured conservation impact or adoption claim.                                                                                                  |
| Open licensing                 | Apache-2.0 code and CC BY 4.0 original documentation and fixtures. See [data sources](../data/SOURCES.md) for CC0 inputs and exceptions.                                                                           |
| Ownership                      | The maintainer is named in CITATION.cff. AI assistance and review status are disclosed in [provenance](PROVENANCE.md).                                                                                             |
| Platform independence          | A static build, local CLI and importable library work without a hosted backend. Installation and building require a JavaScript toolchain.                                                                          |
| Documentation                  | README, source register, architecture, validation, limits and reporting guidance are in the repository.                                                                                                            |
| Data extraction                | Users retain their input. Corrected copies, text or structured reports and draft treatment records are portable. Some package structures still need manual checking.                                               |
| Privacy and applicable law     | No accounts or telemetry. Selected files are processed locally. Publishers remain responsible for permissions, law and community consent. No independent legal assessment.                                         |
| Standards and interoperability | Darwin Core, Camtrap DP, WGS84 and draft RASD conventions inform the implementation. This is a partial reader and writer. Full conformance and assistive-technology review are outstanding.                        |
| Do no harm                     | [Misuse](MISUSE.md) describes withheld outputs and residual risk. [Limits](LIMITS.md) covers overconfidence and the conservation cost of excessive masking. No conservation specialist has audited the safeguards. |
