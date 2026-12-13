-- Migration v5: row-level security for supplements, private reports bucket
-- Run this in the Supabase SQL Editor after database_v4.sql.
-- The server uses the service-role key, which bypasses these rules; they stop
-- direct access with the public anon key.

-- ── supplements ───────────────────────────────────────────────────────────────
ALTER TABLE supplements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own supplements"
  ON supplements FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);


-- ── supplement_logs ───────────────────────────────────────────────────────────
ALTER TABLE supplement_logs ENABLE ROW LEVEL SECURITY;

-- A log row must belong to the user and point at one of the user's own supplements.
CREATE POLICY "Users can manage own supplement_logs"
  ON supplement_logs FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM supplements s
      WHERE s.id = supplement_logs.supplement_id
        AND s.user_id = (select auth.uid())
    )
  );


-- ── storage: reports bucket ───────────────────────────────────────────────────
-- Medical files must not be reachable through public URLs.
-- No storage.objects policies are added, so only the server (service role) can read them.
UPDATE storage.buckets SET public = false WHERE id = 'reports';


-- ── handle_new_user ───────────────────────────────────────────────────────────
-- Trigger function that creates a profile on sign-up. Triggers don't need EXECUTE
-- for the API roles, so nobody should be able to call it through /rest/v1/rpc.
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;


-- ── server-only writes ────────────────────────────────────────────────────────
-- These tables are written only by the server (service role). Direct client
-- writes allowed forged file paths, fake like counts and invalid risk levels.
DROP POLICY IF EXISTS "Users can insert own reports" ON reports;
DROP POLICY IF EXISTS "Users can update own reports" ON reports;
DROP POLICY IF EXISTS "Users can insert own assessments" ON assessments;
DROP POLICY IF EXISTS "Users can insert recommendations for own assessments" ON recommendations;
DROP POLICY IF EXISTS "Users can insert own community_posts" ON community_posts;
DROP POLICY IF EXISTS "Users can insert own doctor_reviews" ON doctor_reviews;
REVOKE INSERT, UPDATE ON reports, assessments, recommendations, community_posts, doctor_reviews FROM anon, authenticated;

-- Value checks (NOT VALID: existing rows are left as they are)
ALTER TABLE assessments ADD CONSTRAINT assessments_risk_chk CHECK (risk_level IN ('none','at_risk','pcos_positive') AND risk_score BETWEEN 0 AND 100) NOT VALID;
ALTER TABLE doctor_reviews ADD CONSTRAINT doctor_name_len CHECK (char_length(doctor_name) <= 200) NOT VALID;
ALTER TABLE community_posts ADD CONSTRAINT content_len CHECK (char_length(content) <= 5000) NOT VALID;
