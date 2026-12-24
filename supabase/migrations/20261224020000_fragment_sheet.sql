-- A fragment's own name, role, picture and card face, before it is given a type (OBJ-001). It is
-- { version, label, fields }, the same shape a representation has, and becomes its first one.
alter table fragments add column sheet jsonb;
alter table fragments add constraint fragments_sheet_check check (sheet is null or jsonb_typeof(sheet) = 'object');
