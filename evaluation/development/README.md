# Development rounds (not the published figures)

Each round is 60 ads: the manifest (`sample.json`: ids and links) and the labels. After each one
the extractor was changed to fix what it got wrong, so these figures say nothing about other ads.
The published round is a fresh sample that leaves out every ad of every round here (same id, same
company and title, or same description) and lives in `evaluation/`.

| Round | Seed | Extractor | Precision | Recall | Requirement class | Labeller agreement (F1) |
| --- | --- | --- | --- | --- | --- | --- |
| [round-1](round-1/) | `stackgap-eval-1` | 2 | 99.1% | 96.2% | 83.4% | 99.4% |
| [round-2](round-2/) | `stackgap-eval-2` | 4 | 95.0% | 93.4% | 70.9% | 99.3% |

The labels are AI-made, by two instances of the same model and an adjudicator.
