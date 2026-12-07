CREATE TABLE public.shiprocket_cod_report (
  digest text PRIMARY KEY, source text NOT NULL CHECK (source IN ('admin','webhook')),
  lines integer NOT NULL CHECK (lines >= 0), received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.shiprocket_cod_line (
  fingerprint text PRIMARY KEY, digest text NOT NULL REFERENCES public.shiprocket_cod_report(digest),
  awb text NOT NULL, order_ref text NOT NULL, due bigint CHECK (due >= 0), paid bigint CHECK (paid >= 0), utr text NOT NULL,
  CHECK (due IS NOT NULL OR (paid IS NOT NULL AND utr <> ''))
);
CREATE INDEX shiprocket_cod_line_awb ON public.shiprocket_cod_line(awb);
CREATE INDEX shiprocket_cod_line_utr ON public.shiprocket_cod_line(utr) WHERE utr <> '';
ALTER TABLE public.shiprocket_cod_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shiprocket_cod_line ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shiprocket_cod_report, public.shiprocket_cod_line FROM PUBLIC, anon, authenticated;

CREATE TABLE public.shiprocket_cod_transfer (
  fingerprint text PRIMARY KEY, digest text NOT NULL REFERENCES public.shiprocket_cod_report(digest),
  crf text NOT NULL, utr text NOT NULL, gross bigint CHECK(gross>=0), fees bigint CHECK(fees>=0),
  net bigint NOT NULL CHECK(net>=0), method text NOT NULL, status text NOT NULL, reported_date text NOT NULL
);
CREATE INDEX shiprocket_cod_transfer_crf ON public.shiprocket_cod_transfer(crf);
ALTER TABLE public.shiprocket_cod_transfer ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shiprocket_cod_transfer FROM PUBLIC, anon, authenticated;
CREATE VIEW public.shiprocket_cod_payouts WITH (security_invoker=true) AS
SELECT DISTINCT ON (t.crf) t.crf,t.utr,t.gross,t.fees,t.net,t.method,t.status,t.reported_date,r.received_at,
  CASE WHEN t.method ILIKE '%wallet%' THEN 'Wallet transfer'
    WHEN t.status ~* '(fail|revers|cancel|hold|pend|initiat|process)' THEN 'Check carrier status'
    WHEN t.utr='' THEN 'Awaiting UTR'
    WHEN t.gross IS NOT NULL AND t.fees IS NOT NULL AND t.gross-t.fees<>t.net THEN 'Amount difference'
    WHEN (SELECT count(*) FROM public."BankTransaction" b WHERE upper(trim(b.reference))=t.utr
      AND b."creditPaise"=t.net AND b."creditPaise">0 AND b."debitPaise"=0)=1
      AND NOT EXISTS(SELECT 1 FROM public.shiprocket_cod_transfer ot WHERE ot.utr=t.utr AND ot.crf<>t.crf)
      THEN 'Bank matched' ELSE 'Awaiting bank match' END AS bank_state
FROM public.shiprocket_cod_transfer t JOIN public.shiprocket_cod_report r ON r.digest=t.digest
ORDER BY t.crf,r.received_at DESC,t.fingerprint;
REVOKE ALL ON public.shiprocket_cod_payouts FROM PUBLIC, anon, authenticated;

CREATE VIEW public.shiprocket_cod_ledger WITH (security_invoker = true) AS
WITH evidence AS (
  SELECT awb, min(due) due, min(paid) paid, nullif(min(utr) FILTER (WHERE utr <> ''),'') utr,
    count(DISTINCT due)>1 OR count(DISTINCT paid)>1 OR count(DISTINCT utr) FILTER (WHERE utr <> '')>1 AS conflict
  FROM public.shiprocket_cod_line GROUP BY awb
), transfers AS (
  SELECT utr,sum(paid) amount FROM evidence WHERE utr IS NOT NULL GROUP BY utr HAVING NOT bool_or(conflict)
), bank AS (
  SELECT t.utr FROM transfers t JOIN public."BankTransaction" b ON upper(trim(b.reference))=t.utr
    AND b."creditPaise"=t.amount AND b."creditPaise">0 AND b."debitPaise"=0
  GROUP BY t.utr HAVING count(*)=1
), orders AS (
  SELECT o.*, count(*) OVER(PARTITION BY nullif(o."awbNumber",'')) same_awb
    FROM public."Order" o WHERE upper(o."paymentMethod")='COD'
)
SELECT o."orderNumber" order_number,coalesce(nullif(o."awbNumber",''),e.awb) awb,o.status::text shipment_status,
  o.total::bigint expected,e.due,e.paid,e.utr,o."createdAt" created_at,
  CASE WHEN o.id IS NULL THEN 'Unmatched waybill'
    WHEN e.conflict OR (e.awb IS NOT NULL AND o.same_awb>1) THEN 'Conflicting evidence'
    WHEN e.awb IS NOT NULL AND o.status::text IN ('CANCELLED','CANCELLED_BUG','RETURNED','REFUNDED') THEN 'Review return'
    WHEN (e.due IS NOT NULL AND e.due<>o.total) OR (e.paid IS NOT NULL AND e.paid<>coalesce(e.due,o.total)) THEN 'Amount difference'
    WHEN b.utr IS NOT NULL THEN 'Bank matched'
    WHEN e.paid IS NOT NULL THEN 'Carrier remitted'
    WHEN e.due IS NOT NULL OR o.status::text='DELIVERED' THEN 'Awaiting remittance'
    WHEN o.status::text IN ('CANCELLED','CANCELLED_BUG','RETURNED','REFUNDED') THEN 'Closed'
    ELSE 'Awaiting delivery' END AS state
FROM orders o FULL JOIN evidence e ON e.awb=o."awbNumber"
LEFT JOIN bank b ON b.utr=e.utr;
REVOKE ALL ON public.shiprocket_cod_ledger FROM PUBLIC, anon, authenticated;
