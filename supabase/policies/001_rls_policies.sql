-- ==============================================================================
-- FinPilot AI — Supabase Row Level Security (RLS) Policies
-- Enforces strict multi-tenant isolation at the PostgreSQL database layer.
-- ==============================================================================

-- Helper function: checks if the current authenticated Supabase user belongs to a business
CREATE OR REPLACE FUNCTION public.is_business_member(target_business_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.business_members bm
        WHERE bm.business_id = target_business_id
          AND bm.user_id = auth.uid()
          AND bm.status = 'active'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Helper function: checks if the user holds a privileged role in the business
CREATE OR REPLACE FUNCTION public.has_business_role(target_business_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.business_members bm
        WHERE bm.business_id = target_business_id
          AND bm.user_id = auth.uid()
          AND bm.status = 'active'
          AND bm.role = ANY(allowed_roles)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reconciliation_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view and update only their own profile
CREATE POLICY profiles_select_own ON public.profiles
    FOR SELECT USING (id = auth.uid());
CREATE POLICY profiles_update_own ON public.profiles
    FOR UPDATE USING (id = auth.uid());
CREATE POLICY profiles_insert_own ON public.profiles
    FOR INSERT WITH CHECK (id = auth.uid());

-- Businesses: visible only to active members (or demo workspace read-only)
CREATE POLICY businesses_select_member ON public.businesses
    FOR SELECT USING (public.is_business_member(id) OR is_demo = TRUE);
CREATE POLICY businesses_insert_auth ON public.businesses
    FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY businesses_update_admin ON public.businesses
    FOR UPDATE USING (public.has_business_role(id, ARRAY['Owner', 'Admin']));

-- Business Members
CREATE POLICY members_select_tenant ON public.business_members
    FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY members_manage_admin ON public.business_members
    FOR ALL USING (public.has_business_role(business_id, ARRAY['Owner', 'Admin']));

-- Tenant-scoped tables: SELECT for any active member; WRITE for non-Viewer roles
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'suppliers', 'customers', 'invoices', 'invoice_items',
        'expenses', 'bank_transactions', 'reconciliation_matches',
        'financial_reports', 'notifications', 'business_settings'
    ]
    LOOP
        EXECUTE format('CREATE POLICY %s_select_tenant ON public.%s FOR SELECT USING (public.is_business_member(business_id));', tbl, tbl);
        EXECUTE format('CREATE POLICY %s_insert_tenant ON public.%s FOR INSERT WITH CHECK (public.has_business_role(business_id, ARRAY[''Owner'', ''Admin'', ''Finance Manager'', ''Accountant'']));', tbl, tbl);
        EXECUTE format('CREATE POLICY %s_update_tenant ON public.%s FOR UPDATE USING (public.has_business_role(business_id, ARRAY[''Owner'', ''Admin'', ''Finance Manager'', ''Accountant'']));', tbl, tbl);
        EXECUTE format('CREATE POLICY %s_delete_tenant ON public.%s FOR DELETE USING (public.has_business_role(business_id, ARRAY[''Owner'', ''Admin'', ''Finance Manager'']));', tbl, tbl);
    END LOOP;
END $$;

-- Audit Logs: immutable (insert + select only for members; no update/delete via client)
CREATE POLICY audit_logs_select_tenant ON public.audit_logs
    FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY audit_logs_insert_tenant ON public.audit_logs
    FOR INSERT WITH CHECK (public.is_business_member(business_id));

-- Supabase Storage bucket policy (create bucket 'finpilot-documents' as private in Supabase)
-- Objects stored under '<business_id>/<folder>/<filename>'
CREATE POLICY storage_tenant_read ON storage.objects
    FOR SELECT USING (
        bucket_id = 'finpilot-documents'
        AND public.is_business_member((storage.foldername(name))[1]::UUID)
    );
CREATE POLICY storage_tenant_insert ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'finpilot-documents'
        AND public.has_business_role((storage.foldername(name))[1]::UUID, ARRAY['Owner', 'Admin', 'Finance Manager', 'Accountant'])
    );
