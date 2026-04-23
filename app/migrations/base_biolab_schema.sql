CREATE EXTENSION IF NOT EXISTS "pgcrypto"; --gen_random_uuid() function
CREATE EXTENSION IF NOT EXISTS "btree_gin"; -- GIN index on JSONB

-- Core tables for chain

-- 1.1 Project: Top level for a research study.

CREATE TABLE project (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    pi_name TEXT NOT NULL, -- Principal Investigator/Chief Researcher
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

COMMENT ON TABLE project IS 'Research study or current project.';
COMMENT ON COLUMN project.pi_name IS 'Principal investigator full name';


-- 1.2 SUBJECT TABLE: represents the biological source (patient, animal, or even environemntal site). For humans samples, never store with real name.
CREATE TABLE subject (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES project(id),
    anon_code TEXT NOT NULL, -- Anonymized code for the subject (e.g., "SUBJ001"), never real names
    source_type TEXT NOT NULL CHECK (source_type IN ('human', 'animal', 'environmental', 'food', 'clinical_isolate', 'other')),
    collection_date DATE,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (project_id, anon_code) -- Ensure unique code within a project
);

COMMENT ON COLUMN subject.anon_code IS 'Anonymized code for the subject (e.g., "SUBJ001"), never real names';

--1.3 SAMPLE TABLE: the physical specimen collected from the subject. One subject can have multiple samples (e.g., multiple time points, different body sites).
-- metadata_mixs stores MIxS-compliant as flexible JSONB

CREATE TABLE sample (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL REFERENCES subject(id),
    barcode TEXT UNIQUE, -- unique barcode for the sample
    sample_type TEXT NOT NULL
                        CHECK (sample_type IN ('blood', 'sputum', 'urine', 'swab',
                                                'stool', 'tissue', 'water', 'soil',
                                                'food', 'culture', 'other')),
    storage_location TEXT, -- must be filled as Freezer, Shelf, Box, etc.
    collector TEXT, -- name of the person who collected the sample
    collected_at TIMESTAMPTZ,
    -- MIxS std metadata
    metadata_mixs JSONB, -- Flexible JSONB for MIxS-compliant metadata
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_sample_subject ON sample(subject_id);
CREATE INDEX idx_sample_barcode ON sample(barcode);
CREATE INDEX idx_sample_metadata_gin ON sample USING GIN (metadata_mixs);

COMMENT ON COLUMN sample.metadata_mixs IS 'MIxS-compliant metadata. Keys follow INSDC/MIxS field names for NCBI/ENA compatibility.';
COMMENT ON COLUMN sample.storage_location IS 'Human-readable location; e.g. "Freezar A/ BOX-3/ SLOT-B5';

--1.4 ISOLATE TABLE: bacterial/fungal culture isolated from a sample. WGS sequencing for isolates. 16S directly from samples has 'sequencing_run' as no isolate.
CREATE TABLE isolate (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sample_id UUID NOT NULL REFERENCES sample(id),
    organism_name TEXT, -- e.g. 'Staphylococcus aureus'.
    strain_id TEXT, -- lab-specific strain identifier, e.g. 'SAU-001'
    passage_number INT NOT NULL DEFAULT 0, -- number of times the isolate has been subcultured
    growth_conditions TEXT, -- e.g. '37C, aerobic, blood agar',
    biosafety_level TEXT NOT NULL CHECK (biosafety_level IN ('BSL-1', 'BSL-2', 'BSL-3', 'BSL-4')),
    storage_location TEXT, -- e.g. Freezer, Shelf, Box, etc.
    isolated_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_isolate_sample ON isolate(sample_id);
CREATE INDEX idx_isolate_organism ON isolate(organism_name);

COMMENT ON COLUMN isolate.passage_number IS 'Number of times the isolate has been subcultured. 0 means original culture from sample. Crucial for reproducibility and tracking potential genetic drift.';
COMMENT ON COLUMN isolate.biosafety_level IS 'BSL classification determines the physical access controls in the lab.';

--1.5 SEQUENCING PLATFORM TABLE: instrument or technology used for sequencing. Stored as rows for extensibility.
CREATE TABLE platform (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE, --e.g. Illumina MiSeq
    technology TEXT NOT NULL
                    CHECK (technology IN ('illumina', 'nanopore', 'pacbio', 'ion_torrent', 'sanger', 'other')),
    read_type TEXT NOT NULL
                    CHECK (read_type IN ('short', 'long', 'short_paired', 'sanger', 'other')),
    description TEXT
);

COMMENT ON TABLE platform IS
    'Sequencing instrument catalogue. Add new instruments here without schema changes.';

--1.6 SEQUENCING RUN TABLE: single sequencing event. Links to sample (16s) or isolate (WGS).
-- exactly ONE of isolate_id or sample_id depending on the run type.
CREATE TABLE sequencing_run (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id UUID NOT NULL REFERENCES platform(id),
    isolate_id UUID REFERENCES isolate(id), --set for WGS
    sample_id UUID REFERENCES sample(id), --set for 16S
    run_type TEXT NOT NULL
                        CHECK (run_type IN ('wgs', '16s_rrna', 'amplicon', 'metagenomics', 'sanger')),
    library_prep TEXT, -- e.g. 'NEXTERA XT', '16s v3-v4'
    status TEXT NOT NULL DEFAULT 'registered' 
                        CHECK (status IN ('registered', 'in_progress', 'uploaded', 'qc_passed', 'qc_failed', 'archived')),
    run_at TIMESTAMPTZ,
    operator TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    -- FOR WGS runs isolate is mandatory; 16s or metagenomics sample is mandatory.
    CONSTRAINT chk_run_target CHECK (
        (run_type = 'wgs' AND isolate_id IS NOT NULL AND sample_id IS NULL) OR
        (run_type != 'wgs' AND sample_id IS NOT NULL AND isolate_id IS NULL) OR
        (run_type = 'sanger' AND (isolate_id IS NOT NULL OR sample_id IS NOT NULL))
    )
);

CREATE INDEX idx_run_isolate ON sequencing_run(isolate_id);
CREATE INDEX idx_run_sample ON sequencing_run(sample_id);
CREATE INDEX idx_run_platform ON sequencing_run(platform_id);
CREATE INDEX idx_run_status ON sequencing_run(status);

COMMENT ON COLUMN sequencing_run.run_type IS 'WGS Must link to isolate. 16s/metagenomics runs link direclty to sample.';
COMMENT ON COLUMN sequencing_run.status IS 'Pipeline trigger: celery activates when transitions to upload';

--1.7 FILE TABLE: digital output of sequencing run (FASTQ, BAM, ab1, etc.)
-- given the file size, we use object storaage and only store path and SHA-256 hash for integrity verification.
CREATE TABLE data_file (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id UUID NOT NULL REFERENCES sequencing_run(id),
    file_type TEXT NOT NULL 
                    CHECK (file_type IN ('fastq', 'fastq_gz', 'bam', 'cram',
                                    'ab1', 'fast5', 'pod5',
                                    'vcf', 'gff', 'fasta', 'other')),
    storage_path TEXT NOT NULL UNIQUE, -- e.g . S3 URI or minio://...
    file_size_bytes BIGINT, -- in bytes
    sha256_hash CHAR(64), -- hex for integrity verification
    read_pair TEXT CHECK (read_pair IN ('R1', 'R2', 'merged', 'unpaired')),
    status TEXT NOT NULL DEFAULT 'uploaded'
                    CHECK (status IN ('uploading', 'uploaded', 'verified', 'corrupted', 'archived')),
    uploaded_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_file_run ON data_file(run_id);
CREATE INDEX idx_file_status ON data_file(status);
CREATE INDEX idx_file_hash ON data_file(sha256_hash);

COMMENT ON COLUMN data_file.sha256_hash IS 'Computed at upload. Recomputed every download for comparison. Mismatch flags corruption.';
COMMENT ON COLUMN data_file.storage_path IS 'Object storage URI, Never inside the database';
COMMENT ON COLUMN data_file.read_pair IS 'For paired-end such as illumina use R1 or R2, nanopore or sanger assume unpaired';

--2, QC AUDIT: Immutable record of EVERY insert/update/delete/ on core tables. ROWS NEVER DELETED
CREATE TABLE audit_log (
    id BIGSERIAL PRIMARY KEY,
    table_name TEXT NOT NULL,
    record_id UUID NOT NULL, -- Primary key of the changed row
    operation TEXT NOT NULL
                    CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
    changed_by TEXT NOT NULL DEFAULT current_user,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    old_data JSONB, -- (null for INSERT)
    new_data JSONB, -- (null for DELETE)
    reason TEXT -- optional note for justification
);

CREATE INDEX idx_audit_table ON audit_log(table_name);
CREATE INDEX idx_audit_record ON audit_log(record_id);
CREATE INDEX idx_audit_changed_at ON audit_log(changed_at DESC);
CREATE INDEX idx_audit_operation ON audit_log(operation);

COMMENT ON TABLE audit_log IS  'Immutable audit trail. Rows are never deleted. Required for GLP compliance.';
COMMENT ON COLUMN audit_log.reason IS 'Justification for a change, required for lab policty';

-- Trigger functions for any INS/DEL/UPD on core tables
CREATE OR REPLACE FUNCTION fn_audit_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    IF (TG_OP = 'INSERT') THEN
        INSERT INTO audit_log(table_name, record_id, operation, new_data)
        VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', to_jsonb(NEW));
        RETURN NEW;

    ELSIF (TG_OP = 'UPDATE') THEN
        -- Only log if something actually changed (avoids noise from no-op updates)
        IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
            INSERT INTO audit_log(table_name, record_id, operation, old_data, new_data)
            VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW));
        END IF;
        RETURN NEW;

    ELSIF (TG_OP = 'DELETE') THEN
        INSERT INTO audit_log(table_name, record_id, operation, old_data)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', to_jsonb(OLD));
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

-- Attach the trigger to every core table
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'project', 'subject', 'sample', 'isolate',
        'platform', 'sequencing_run', 'data_file'
    ]
    LOOP
        EXECUTE format('
            CREATE TRIGGER trg_audit_%I
            AFTER INSERT OR UPDATE OR DELETE ON %I
            FOR EACH ROW EXECUTE FUNCTION fn_audit_trigger();
        ', t, t);
    END LOOP;
END;
$$;


-- updated_at auto-maintenance trigger
-- Keeps updated_at current without relying on the application layer.
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'project', 'subject', 'sample', 'isolate',
        'sequencing_run', 'data_file'
    ]
    LOOP
        EXECUTE format('
            CREATE TRIGGER trg_updated_at_%I
            BEFORE UPDATE ON %I
            FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
        ', t, t);
    END LOOP;
END;
$$;

--3 ROLE BASED ACCESS CONTROL. Create roles for different lab members, each one with minimum needed permissions.
-- Lab technician: insert and update samples/isolates, can't delete or read audit log
CREATE ROLE lexonella_tech NOLOGIN;
GRANT USAGE ON SCHEMA public TO lexonella_tech;
GRANT SELECT, INSERT, UPDATE ON
    project, subject, sample, isolate, platform, sequencing_run, data_file TO lexonella_tech;

-- Bioinformatician: full access to seq data, cannot alter sample/subject records
CREATE ROLE lexonella_bioinf NOLOGIN;
GRANT USAGE ON SCHEMA public TO lexonella_bioinf;
GRANT SELECT ON project, subject, sample, isolate, platform TO lexonella_bioinf;
GRANT SELECT, INSERT, UPDATE ON sequencing_run, data_file TO lexonella_bioinf;

-- Lab manager: can read all tables including audit log, cant modify data
CREATE ROLE lexonella_pi NOLOGIN;
GRANT USAGE ON SCHEMA public TO lexonella_pi;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO lexonella_pi;

--Admin: manage user and schema only, cant alter scientific data
CREATE ROLE lexonella_admin NOLOGIN;
GRANT USAGE ON SCHEMA public TO lexonella_admin;
GRANT SELECT ON audit_log TO lexonella_admin;


-- 4 seed data: 
INSERT INTO platform (name, technology, read_type, description) VALUES
    ('Illumina MiSeq',    'illumina',  'short_paired', 'Short-read paired-end, 2×300bp. Used for WGS and 16S amplicon.'),
    ('Illumina NextSeq',  'illumina',  'short_paired', 'Short-read paired-end, 2×150bp. Higher throughput WGS.'),
    ('Oxford Nanopore MinION',  'nanopore', 'long', 'Long-read portable sequencer. Used for hybrid assembly.'),
    ('Oxford Nanopore GridION', 'nanopore', 'long', 'Long-read benchtop sequencer. Higher throughput than MinION.'),
    ('Sanger ABI 3730xl', 'sanger',    'sanger',       'Capillary electrophoresis. Used for single-gene confirmation.');


--example project
INSERT INTO project (name, description, pi_name, status)
VALUES (
    'AMR Surveillance 2026',
    'Antimicrobial resistance surveillance in clinical isolates.',
    'Dr. A. Kim',
    'active'
);

-- USEFUL VIEWS: for common queries and to abstract away complexity from the application layer.

-- Full sample lineage: subject → sample → isolate (if any)
CREATE VIEW v_sample_lineage AS
SELECT
    p.name                          AS project_name,
    s.anon_code                     AS subject_code,
    s.source_type,
    sp.barcode,
    sp.sample_type,
    sp.storage_location,
    sp.collected_at,
    i.organism_name,
    i.strain_id,
    i.passage_number,
    i.biosafety_level
FROM project       p
JOIN subject       s  ON s.project_id = p.id
JOIN sample        sp ON sp.subject_id = s.id
LEFT JOIN isolate  i  ON i.sample_id   = sp.id;

-- All sequencing runs with their file counts and sizes
CREATE VIEW v_run_summary AS
SELECT
    r.id                            AS run_id,
    r.run_type,
    r.status,
    pl.name                         AS platform,
    i.organism_name,
    i.strain_id,
    r.run_at,
    COUNT(f.id)                     AS file_count,
    SUM(f.file_size_bytes)          AS total_bytes
FROM sequencing_run r
JOIN platform        pl ON pl.id = r.platform_id
LEFT JOIN isolate     i  ON i.id  = r.isolate_id
LEFT JOIN data_file   f  ON f.run_id = r.id
GROUP BY r.id, r.run_type, r.status, pl.name, i.organism_name, i.strain_id, r.run_at;

-- Recent audit activity (last 200 changes)
CREATE VIEW v_recent_audit AS
SELECT
    changed_at,
    operation,
    table_name,
    record_id,
    changed_by,
    reason
FROM audit_log
ORDER BY changed_at DESC
LIMIT 200;
