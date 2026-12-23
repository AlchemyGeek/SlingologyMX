CREATE TABLE public.maintenance_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  aircraft_id uuid NOT NULL REFERENCES public.aircraft(id) ON DELETE CASCADE,
  maintenance_log_id uuid NOT NULL REFERENCES public.maintenance_logs(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  content text NOT NULL DEFAULT '' CHECK (char_length(content) <= 200000),
  share_token text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  share_enabled boolean NOT NULL DEFAULT false,
  last_comment_at timestamptz,
  last_owner_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX maintenance_documents_share_token_idx ON public.maintenance_documents (share_token);
CREATE INDEX maintenance_documents_log_idx ON public.maintenance_documents (maintenance_log_id);
CREATE INDEX maintenance_documents_owner_idx ON public.maintenance_documents (user_id, aircraft_id);
CREATE INDEX maintenance_documents_aircraft_idx ON public.maintenance_documents (aircraft_id);

CREATE TABLE public.maintenance_document_reviewers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  aircraft_id uuid NOT NULL REFERENCES public.aircraft(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.maintenance_documents(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 255),
  device_token_hashes text[] NOT NULL DEFAULT '{}',
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, email)
);
CREATE INDEX maintenance_document_reviewers_owner_idx ON public.maintenance_document_reviewers (user_id, aircraft_id);
CREATE INDEX maintenance_document_reviewers_aircraft_idx ON public.maintenance_document_reviewers (aircraft_id);

CREATE TABLE public.maintenance_document_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  aircraft_id uuid NOT NULL REFERENCES public.aircraft(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.maintenance_documents(id) ON DELETE CASCADE,
  section_id text CHECK (section_id IS NULL OR char_length(section_id) BETWEEN 1 AND 200),
  section_heading text CHECK (section_heading IS NULL OR char_length(section_heading) <= 300),
  parent_id uuid REFERENCES public.maintenance_document_comments(id) ON DELETE CASCADE,
  reviewer_id uuid REFERENCES public.maintenance_document_reviewers(id) ON DELETE SET NULL,
  author_name text NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 100),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);
CREATE INDEX maintenance_document_comments_doc_idx ON public.maintenance_document_comments (document_id, created_at);
CREATE INDEX maintenance_document_comments_parent_idx ON public.maintenance_document_comments (parent_id);
CREATE INDEX maintenance_document_comments_reviewer_idx ON public.maintenance_document_comments (reviewer_id);
CREATE INDEX maintenance_document_comments_owner_idx ON public.maintenance_document_comments (user_id, aircraft_id);
CREATE INDEX maintenance_document_comments_aircraft_idx ON public.maintenance_document_comments (aircraft_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_documents, public.maintenance_document_reviewers, public.maintenance_document_comments TO authenticated;
GRANT ALL ON public.maintenance_documents, public.maintenance_document_reviewers, public.maintenance_document_comments TO service_role;

ALTER TABLE public.maintenance_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_document_reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_document_comments ENABLE ROW LEVEL SECURITY;

-- Reviewers and comments always take their owner and aircraft from the document they belong to.
CREATE OR REPLACE FUNCTION public.set_maintenance_document_child_scope()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  doc record;
BEGIN
  SELECT d.user_id, d.aircraft_id INTO doc FROM public.maintenance_documents d WHERE d.id = NEW.document_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found';
  END IF;
  NEW.user_id := doc.user_id;
  NEW.aircraft_id := doc.aircraft_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_maintenance_document_comment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  parent record;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    SELECT c.document_id, c.parent_id INTO parent FROM public.maintenance_document_comments c WHERE c.id = NEW.parent_id;
    IF NOT FOUND OR parent.document_id <> NEW.document_id OR parent.parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'A reply must answer a top-level comment in the same document';
    END IF;
  END IF;
  IF NEW.reviewer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.maintenance_document_reviewers r WHERE r.id = NEW.reviewer_id AND r.document_id = NEW.document_id
  ) THEN
    RAISE EXCEPTION 'Reviewer does not belong to this document';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER maintenance_document_reviewers_scope BEFORE INSERT OR UPDATE ON public.maintenance_document_reviewers
  FOR EACH ROW EXECUTE FUNCTION public.set_maintenance_document_child_scope();
CREATE TRIGGER maintenance_document_comments_scope BEFORE INSERT OR UPDATE ON public.maintenance_document_comments
  FOR EACH ROW EXECUTE FUNCTION public.set_maintenance_document_child_scope();
CREATE TRIGGER maintenance_document_comments_validate BEFORE INSERT OR UPDATE ON public.maintenance_document_comments
  FOR EACH ROW EXECUTE FUNCTION public.validate_maintenance_document_comment();
CREATE TRIGGER maintenance_documents_updated BEFORE UPDATE ON public.maintenance_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE POLICY "Owners manage their shop documents" ON public.maintenance_documents
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (
    user_id = (select auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.maintenance_logs m
      WHERE m.id = maintenance_documents.maintenance_log_id
        AND m.user_id = (select auth.uid())
        AND m.aircraft_id = maintenance_documents.aircraft_id
    )
  );

CREATE POLICY "Owners manage their shop reviewers" ON public.maintenance_document_reviewers
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "Owners manage their shop comments" ON public.maintenance_document_comments
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));