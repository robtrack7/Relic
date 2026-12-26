-- What the GM wants from a campaign, gathered by asking (SGA-004). It is read back to them, and
-- everything written afterwards works from it. Like the plan, it is private and never canon.
alter table campaigns add column brief jsonb;
alter table campaigns drop constraint campaigns_stage_check;
alter table campaigns add constraint campaigns_stage_check check (stage in ('asking', 'heard', 'pitching', 'building', 'running', 'dropped'));
