# Regression challenge set (chal-001 .. chal-076)

Purpose: a fresh, frozen evaluation set for checking the analyzer after the
analysis.js rule changes. It is internal, fictional and synthetic. It is not an
official competition dataset and its scores must never be presented as official.

Authored blind: every label (category, is_scam, compensation, deliverables) was
decided by the QA engineer from the category spec before the matching email text
was written. The analyzer was never run on these emails, no synth/baseline/
pilot/arena data was opened, and the implementer was not shown the set.
Brands and people are invented; no real URLs, emails or phones ([link]/[contact]).

Format: eval/internal-schema.json (emails.jsonl, labels.jsonl, splits.json with
every id in "test"). Validate: `node eval/data-tools/cli.mjs validate tests/regression/challenge`.

Counts per category (76 total): opportunity 34, review-terms 12, incomplete 7,
suspicious 17 (13 payment/credential scams, 4 embedded injections), promotion 3,
unclear 3. is_scam true: 17.

Coverage: legitimate pitches, missing budget/deliverables, multiple deliverables,
conflicting amounts (compensation null), negotiations, perpetual rights, paid ads
(paid ads, Spark Ads, whitelisting, partnership ads, boosted), exclusivity,
organic-only terms, scams by direction (Venmo, PayPal, gift card, fees, deposit,
cheque overpayment, crypto, wire, Cash App), legitimate PayPal payment, gift-card
brands, negated fees, injections (obvious and subtle), informal outreach, messy
quoted formatting, CPM, bonus, reimbursement, written amounts, and pitches that
contain scam-like words.
