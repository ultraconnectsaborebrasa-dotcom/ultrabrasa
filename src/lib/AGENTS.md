- Digital-menu time restrictions live in the browser-safe catalog helper and are revalidated by catalog_place_order using the store timezone; PDV stock and WhatsApp schedules remain independent.
- Delivery payment review uses one allowlisted receivables RPC and one shared dialog, reusing the locked payment RPC and invalidating delivery/settlement queries to prevent divergent balances without changing delivery stages.
- Customer-paid claims never create payments; locked claim/rejection RPCs and a snapshot guard reserve claimed-payment confirmation for store staff.
- Courier push uses a private leased assignment outbox and device-scoped FCM tokens; immediate authorized dispatch and existing scheduled recovery share one sender, and ambiguous sends are not replayed.
- Shift closure releases unfinished deliveries without payment or delivery completion; pinned payment associations retain original-shift accounting after reassignment.
- PDV fallback polling probes revision before downloading the snapshot; inbox polling retains unchanged references and parallelizes independent reads to avoid redundant downloads and renders while keeping alerts live.
- Open-order details reuse locked item editing and retain order identity; shared beverage detection keeps catalog recommendations and courier notices consistent with PDV products. Courier reassignment appends to the recipient's active route with ordinary assignment naming while retaining transfer audit events and moving reservations without changing physical stock. Two-delivery exchanges use one locked RPC with expected courier IDs and validate both final reservations so stale assignments and partial swaps cannot occur.
- Team settlement uses admin-only ledger RPCs with idempotent entries and audited cumulative settlement; existing shift payments are read directly rather than duplicated, and personal consumption never modifies sales, inventory, or delivery receipts.
- Normalize persisted delivery fields to form strings with absent coordinates blank; payment-screen editing retains eligibility checks and the original order ID.
- Nota fiscal is a per-order marker set only via locked set_pdv_order_invoice (admin/cashier), never touching items, totals, payments or stock; fiscal emission needs an external provider.
- Product fiscal codes live in admin-only product_fiscal_profiles keyed by PDV product id, written only via save_product_fiscal_profile which audits history; templates fill one product on explicit choice and only "validated" profiles may be issued, so provisional codes never reach Sefaz.
- Paid open orders are editable via locked edit_pdv_paid_order, which keeps existing payments and records balanceDue (collected by pay_pdv_balance) or refundDue, so edits never erase or fabricate receipts. Split payments go through pay_pdv_split and must sum to the order total.

- Delivery visibility transitions are audited by a change-only database trigger in existing operational events; store individual completion requires explicit confirmation, preserving settled records and payment stages.
- Courier completion uses complete_courier_delivery with a validated receipt answer; a status trigger blocks legacy bypasses, while replies never create payments.
- Courier completion opens the shared payment dialog first for a pending balance and requires a separate completion confirmation after its successful payment or explicit receipt answer, preventing fabricated receipts.
- Session recovery resumes SDK refresh on visible focus or network return with serialized checks; transient failures never trigger sign-out or manually restore tokens, preserving revocation.
- Promotion invitations are staff-initiated individual messages only; service-only RPCs preserve sent-message evidence. Generic yes/no is consumed only as the first direct answer to a manual invitation within 24 hours, never as an order confirmation.

- Manual courier unassignment uses release_delivery_assignment with the expected courier ID and admin/cashier authorization; it returns only the selected open stop to assignment, pins existing payment associations and audits the action without cancelling the sale or changing physical stock.
- Courier payroll periods use the existing admin-only month RPCs, loading both months for a cross-month week and filtering inclusive dates; described deductions remain a separate audited ledger and never modify customer receipts. Manual clock/payment edits remain locked, revision-checked and audited, preserving shift-exit side effects.

- Temporary stock closure stores a Cloud expiry and is cleared only by the existing job processor after the deadline; manual robot/stock changes clear expiry so stale timers cannot override staff decisions.
- Next-shift service returns use a private inbound-triggered ledger and the existing managed WhatsApp recovery schedule, never contact-list backfill; deduplicate through leased jobs and recheck the exact next shift, strict 24-hour window, human activity and active orders before sending fixed nonpromotional text. Ambiguous sends remain unresolved, not replayed.

- Brasil NFe issuance is homologation-only in a separate per-order ledger; claim a frozen paid order once, authorize admin/cashier before privileged calls, and consult ambiguous sends without replay. Tax codes must be validated and supported; test authorization never sets the production invoice marker.
- Custom WhatsApp flows use admin-only definitions and private media; exact-keyword inbound triggers or manual individual runs snapshot validated steps, use a locked persistent cursor and the existing recovery worker, and never replay ambiguous sends. Delays are minimums, typing is cosmetic, and every step rechecks the service window, store hours and assigned operator.

- Cash receipt summaries use received() from sales-history, excluding employee consumption; paid() remains order settlement for balance guards so employee debits never reopen a paid order.

- Native WhatsApp message overrides live in business.robotMessages and are edited per key through an admin-authorized atomic RPC; resolve only allowlisted fixed texts, preserve old/new deduplication and keep keyword aliases inside existing service and human/order guards.

- Automatic WhatsApp jobs and keyword-flow steps check persisted same-turn confirmation across Brazilian phone aliases before interpreting and sending; this prevents duplicate ordering after attendance resets without merging histories or blocking manual staff replies.

- Courier direct sales run through one locked idempotent RPC that derives price from the PDV product, creates a settled non-Delivery order, and decrements courier and PDV stock together; settlement reads them from their own ledger so delivery sync and receipt-answer guards stay untouched.

- "Quem deu baixa" comes from a pdv_state trigger that stamps only newly added payments with the authenticated user, so every payment path is covered without touching amounts or stages; closing a paid order's same-phone pending receipt happens in the existing paid-order trigger and never creates a payment.
- Cashier blind counts live in an RPC-only table readable by admins; the cashier screen never receives amounts, and expected cash is derived on the admin side from payments stamped by that user.

- Night-delivery QR codes are opaque RPC-only capabilities; locked courier claims enforce same-day, open-shift and ownership checks, preserve payments and atomically mark ready and assign. QR graphics and camera decoding stay local.

- Order history search is one read-only allowlisted admin/cashier RPC resolving actor names server-side, so the Caixa gets full history without receiving the whole PDV snapshot.

- A courier's pending deliveries form one queue across batches: a nullable per-delivery sequence, written only by the locked expected-order RPC and cleared by triggers on completion, cancellation or reassignment, so new stops fall to the end and batch (route_id) membership, internal positions and history never change. The browser sort in courier-route mirrors the RPC's ordering; batch actions keep using each stop's real route_id.
