-- FeeMatch Ops — Row-Level Security Policies
-- Migration: 002_rls_policies.sql
-- Every tenant-owned table has RLS enabled with policies that check
-- the authenticated user's active membership in the organization.

-- ───────────────────── Enable RLS ─────────────────────

ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payer_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_instances ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE screenshot_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE extracted_payment_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exception_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_records ENABLE ROW LEVEL SECURITY;

-- ───────────────────── Helper function ─────────────────────
-- Returns the set of organization_ids the current user has active membership in.

CREATE OR REPLACE FUNCTION auth.user_organizations()
RETURNS SETOF UUID AS $$
  SELECT organization_id
  FROM organization_members
  WHERE user_id = auth.uid()
    AND active = TRUE;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ───────────────────── Organization-scoped policies ─────────────────────
-- Pattern: SELECT/INSERT/UPDATE/DELETE where organization_id IN auth.user_organizations()

-- Branches
CREATE POLICY branches_select ON branches FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY branches_insert ON branches FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY branches_update ON branches FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY branches_delete ON branches FOR DELETE USING (organization_id IN (SELECT auth.user_organizations()));

-- Batches
CREATE POLICY batches_select ON batches FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY batches_insert ON batches FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY batches_update ON batches FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY batches_delete ON batches FOR DELETE USING (organization_id IN (SELECT auth.user_organizations()));

-- Students
CREATE POLICY students_select ON students FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY students_insert ON students FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY students_update ON students FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY students_delete ON students FOR DELETE USING (organization_id IN (SELECT auth.user_organizations()));

-- Student contacts
CREATE POLICY contacts_select ON student_contacts FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY contacts_insert ON student_contacts FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY contacts_update ON student_contacts FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY contacts_delete ON student_contacts FOR DELETE USING (organization_id IN (SELECT auth.user_organizations()));

-- Payer aliases
CREATE POLICY aliases_select ON payer_aliases FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY aliases_insert ON payer_aliases FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY aliases_delete ON payer_aliases FOR DELETE USING (organization_id IN (SELECT auth.user_organizations()));

-- Fee plans
CREATE POLICY fee_plans_select ON fee_plans FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY fee_plans_insert ON fee_plans FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY fee_plans_update ON fee_plans FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Fee instances
CREATE POLICY fee_instances_select ON fee_instances FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY fee_instances_insert ON fee_instances FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY fee_instances_update ON fee_instances FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Payment sources
CREATE POLICY payment_sources_select ON payment_sources FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY payment_sources_insert ON payment_sources FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY payment_sources_update ON payment_sources FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Payments
CREATE POLICY payments_select ON payments FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY payments_insert ON payments FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY payments_update ON payments FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Payment matches
CREATE POLICY matches_select ON payment_matches FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY matches_insert ON payment_matches FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY matches_update ON payment_matches FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Payment allocations
CREATE POLICY allocations_select ON payment_allocations FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY allocations_insert ON payment_allocations FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY allocations_delete ON payment_allocations FOR DELETE USING (organization_id IN (SELECT auth.user_organizations()));

-- Match suggestions
CREATE POLICY suggestions_select ON match_suggestions FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY suggestions_insert ON match_suggestions FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY suggestions_update ON match_suggestions FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Bank imports
CREATE POLICY bank_imports_select ON bank_imports FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY bank_imports_insert ON bank_imports FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));

-- Bank transactions
CREATE POLICY bank_txns_select ON bank_transactions FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY bank_txns_insert ON bank_transactions FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY bank_txns_update ON bank_transactions FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Screenshots
CREATE POLICY screenshots_select ON screenshot_documents FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY screenshots_insert ON screenshot_documents FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY screenshots_update ON screenshot_documents FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Extracted fields
CREATE POLICY extracted_select ON extracted_payment_fields FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY extracted_insert ON extracted_payment_fields FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY extracted_update ON extracted_payment_fields FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Exceptions
CREATE POLICY exceptions_select ON exceptions FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY exceptions_insert ON exceptions FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY exceptions_update ON exceptions FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Exception comments
CREATE POLICY ex_comments_select ON exception_comments FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY ex_comments_insert ON exception_comments FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));

-- Message templates
CREATE POLICY templates_select ON message_templates FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY templates_insert ON message_templates FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY templates_update ON message_templates FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Message logs
CREATE POLICY msg_logs_select ON message_logs FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY msg_logs_insert ON message_logs FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY msg_logs_update ON message_logs FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Consents
CREATE POLICY consents_select ON consents FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY consents_insert ON consents FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY consents_update ON consents FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Imports
CREATE POLICY imports_select ON imports FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY imports_insert ON imports FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY imports_update ON imports FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Import rows
CREATE POLICY import_rows_select ON import_rows FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY import_rows_insert ON import_rows FOR INSERT WITH CHECK (organization_id IN (SELECT auth.user_organizations()));
CREATE POLICY import_rows_update ON import_rows FOR UPDATE USING (organization_id IN (SELECT auth.user_organizations()));

-- Audit logs — SELECT only for members, INSERT only server-side (service role)
CREATE POLICY audit_select ON audit_logs FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));
-- No INSERT/UPDATE/DELETE policy for authenticated users — only service role can write

-- Subscriptions
CREATE POLICY subscriptions_select ON subscriptions FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));

-- Usage records
CREATE POLICY usage_select ON usage_records FOR SELECT USING (organization_id IN (SELECT auth.user_organizations()));

-- ───────────────────── Organization members ─────────────────────
-- Users can see members of organizations they belong to
CREATE POLICY members_select ON organization_members FOR SELECT USING (
  organization_id IN (SELECT auth.user_organizations())
);
-- Only owners/admins can insert/update members
CREATE POLICY members_insert ON organization_members FOR INSERT WITH CHECK (
  organization_id IN (
    SELECT organization_id FROM organization_members
    WHERE user_id = auth.uid() AND active = TRUE AND role IN ('owner', 'admin')
  )
);
CREATE POLICY members_update ON organization_members FOR UPDATE USING (
  organization_id IN (
    SELECT organization_id FROM organization_members
    WHERE user_id = auth.uid() AND active = TRUE AND role IN ('owner', 'admin')
  )
);

-- ───────────────────── Organizations ─────────────────────
-- Users can see organizations they belong to
CREATE POLICY orgs_select ON organizations FOR SELECT USING (
  id IN (SELECT auth.user_organizations())
);
-- Only owners can update
CREATE POLICY orgs_update ON organizations FOR UPDATE USING (
  id IN (
    SELECT organization_id FROM organization_members
    WHERE user_id = auth.uid() AND active = TRUE AND role = 'owner'
  )
);
