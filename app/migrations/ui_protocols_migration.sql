CREATE EXTENSION IF NOT EXISTS "pgcrypto";

ALTER TABLE isolate
    ADD COLUMN IF NOT EXISTS barcode TEXT;

CREATE TABLE IF NOT EXISTS protocol_category (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    parent_id UUID REFERENCES protocol_category(id) ON DELETE CASCADE,
    description TEXT,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS protocol (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID REFERENCES protocol_category(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    description TEXT,
    version TEXT NOT NULL DEFAULT 'v1.0',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS protocol_document (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    protocol_id UUID NOT NULL REFERENCES protocol(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL UNIQUE,
    filename TEXT NOT NULL,
    original_filename TEXT,
    file_size BIGINT,
    mime_type TEXT,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_ui_settings (
    owner_key TEXT PRIMARY KEY DEFAULT 'default',
    theme TEXT NOT NULL DEFAULT 'dark',
    accent_color TEXT NOT NULL DEFAULT '#4f8ef7',
    wallpaper_url TEXT,
    wallpaper_path TEXT,
    logo_url TEXT,
    logo_path TEXT,
    brand_title TEXT NOT NULL DEFAULT 'Lexonella',
    brand_subtitle TEXT NOT NULL DEFAULT 'Lab Management',
    dashboard_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO lab_ui_settings (owner_key)
VALUES ('default')
ON CONFLICT (owner_key) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_protocol_category_parent ON protocol_category(parent_id);
CREATE INDEX IF NOT EXISTS idx_protocol_name ON protocol(name);
CREATE INDEX IF NOT EXISTS idx_protocol_category_id ON protocol(category_id);
CREATE INDEX IF NOT EXISTS idx_protocol_doc_protocol ON protocol_document(protocol_id);

CREATE OR REPLACE FUNCTION fn_set_updated_at_generic()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_updated_at_protocol_category ON protocol_category;
CREATE TRIGGER trg_updated_at_protocol_category
BEFORE UPDATE ON protocol_category
FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at_generic();

DROP TRIGGER IF EXISTS trg_updated_at_protocol ON protocol;
CREATE TRIGGER trg_updated_at_protocol
BEFORE UPDATE ON protocol
FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at_generic();

DROP TRIGGER IF EXISTS trg_updated_at_protocol_document ON protocol_document;
CREATE TRIGGER trg_updated_at_protocol_document
BEFORE UPDATE ON protocol_document
FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at_generic();

DROP TRIGGER IF EXISTS trg_updated_at_lab_ui_settings ON lab_ui_settings;
CREATE TRIGGER trg_updated_at_lab_ui_settings
BEFORE UPDATE ON lab_ui_settings
FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at_generic();

INSERT INTO protocol_category (name, description, sort_order)
SELECT 'POPs', 'Procedimentos operacionais padrão', 0
WHERE NOT EXISTS (SELECT 1 FROM protocol_category WHERE name = 'POPs');
