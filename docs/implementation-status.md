# Implementation and verification status

This file is intentionally conservative. A feature is not marked complete merely because the interface exists.

| Capability | Current status | Evidence required before claiming complete |
| --- | --- | --- |
| Responsive React workspace | Implemented in source | CI build and browser checks at desktop and 360px |
| Local timelocked-vault parameter draft | Implemented | Unit tests and browser workflow |
| Canonical public-input fingerprint | Implemented | Determinism tests; not a contract commitment |
| Candidate opening reconstruction | Not implemented | Official constructor integration and constrained recovery tests |
| Parano1d commitment verification | Not implemented | Known-good and deliberately incorrect opening test vectors |
| Live funded-instance discovery | Not implemented | Synced private node integration and multiple-instance fixture |
| Receipt verification | Not implemented | Official receipt verifier and tampering tests |
| Official wallet file import | Not implemented | Export from Relatch imported by official wallet |
| Node bridge | Not implemented | Authenticated, method-allowlisted bridge with security tests |

## Current safe behavior

The UI can prepare a local public-parameter draft, fingerprint its canonical input, export that draft, and check hexadecimal syntax. It does not reconstruct opening bytes, match an on-chain commitment, query a node, verify receipts, or produce an official wallet import file.
