ALTER POLICY "users_select_policy" ON "users" TO public USING ((
        NULLIF(current_setting('app.is_super_admin', true), '') = 'true'
        OR "users"."id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        OR "users"."auth_provider_id" = NULLIF(current_setting('app.current_auth_provider_id', true), '')::uuid
        OR EXISTS (
          SELECT 1 FROM tenant_memberships m
          WHERE m.user_id = "users"."id"
            AND m.tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        )
      ));