# CDB ecosystem — controlled rollout

## Preview scope
The ecosystem pages, bilingual route definitions, academy curriculum, licensing
comparison and partner interest page are prelaunch content. Existing shop,
checkout, order delivery, customer CRM and payment links remain unchanged.
The partnership CTA points to the existing general Fillout form; it is not an
affiliate enrolment form. The academy has no checkout and licensing has no
available offers.

## Technical pilot (not activated by the preview)
1. Use an isolated Supabase test project or branch. Review and apply
   `supabase/cdb-ecosystem.sql`; check grants and RLS. No production migration is
   applied by this branch. Existing orders are not modified.
2. Set `CDB_PARTNERS_MODE=test`, `CDB_PARTNER_WEBHOOK_SECRET` and the isolated
   Supabase server credentials in a non-production deploy context. Do not copy
   production credentials to test. No mode or invalid mode disables endpoints.
3. Create an approved test partner with a randomly generated opaque code, terms
   acceptance, and an enabled test-mode offer mapped to the corresponding
   Stripe test Payment Link ID and URL. Avoid customer data in references.
4. Configure a **separate** signed Stripe test webhook destination
   `/api/cdb-partner-webhook` for `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `charge.refunded` and
   `charge.dispute.created`. This does not replace the fulfillment webhook.
5. Link: `/api/cdb-partner-link?code=CODE&product=PRODUCT_ID&lang=fr`. The
   endpoint checks active partner, approved offer, mode and Stripe domain.
   Stripe copies the opaque reference into its Checkout Session. No cross-site
   cookie, stored click history or attribution to Etsy/Payhip is implemented.
6. Test paid/unpaid, duplicate payment events, self-referral, mixed modes,
   tax-inclusive price, late/refund/dispute events and omitted tax data.
   Test the existing checkout and download workflow separately.
7. Records are pending, not automatically payable. Before validation and
   payouts, reconcile each session with Stripe, including disputes, refunds,
   settlement, chargebacks, tax, fraud, seller eligibility and contract terms.
   A 30-day initial hold is a proposed pilot setting, not a legal limit.
   The proposed commission model uses the final monthly validated sales count
   (1–9=20%, 10–29=30%, 30+=40%) across that month's eligible net-of-tax sales.
   Compute once at monthly close, round each amount down to a cent and review
   before approval. Later adjustments require reconciliation; no automatic
   payout is implemented. No fee for joining and no recruitment commission.
8. Build and verify the authenticated partner dashboard, admin validation,
   payout/invoicing and retention workflows before accepting actual affiliates.
   Legal/privacy review, opt-in and agreements are gates for production.
9. Only enable live offers after completing the pilot and approving agreement
   and payout controls. Live mode is rejected outside production. Existing
   fulfillment remains independent. Do not take real payments in previews.

## Licensing release gate
No license is granted merely by buying an existing product. Maintain evidence
of authorship, source assets, redistribution terms and the complete text of
each license version. Screen any third-party / stock / template elements.
The license offer table prevents enabling without rights review. Entitlements
are groundwork only — do not seed, grant, sell or deliver before payment
verification, documented license acceptance, private asset mapping and
download authorization are tested. Start with personal-use and approved
commercial-use products, then curated PLR; RR/MRR only upon additional review.
Avoid selling access to a resale/recruitment opportunity.

## Academy production gate
Build original lessons, exercises, assessments, FR/EN editorial review and
accessible video captions. Use the existing learning resources for discovery.
Publish the academy curriculum now only after reviewing the preview; open
enrolment after the actual course, pricing, consumer terms, checkout and
secure access are implemented.
