export function up(pgm) {
  pgm.sql(`
    CREATE TABLE service_heartbeats (
      service text PRIMARY KEY CHECK (service IN ('worker','dispatcher')),
      state text NOT NULL CHECK (state IN ('ready','waiting','busy','error','stopped')),
      detail text NOT NULL DEFAULT '',
      seen_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE TABLE call_diagnostic_events (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      call_attempt_id bigint NOT NULL REFERENCES call_attempts(id) ON DELETE CASCADE,
      stage text NOT NULL CHECK (stage IN ('dispatched','agent_started','dialing','connected','failure','transcript_saved')),
      code text,
      message text NOT NULL DEFAULT '',
      refs jsonb NOT NULL DEFAULT '{}',
      source text NOT NULL DEFAULT 'agent',
      created_at timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX call_diagnostic_events_call_idx ON call_diagnostic_events(call_attempt_id,id);
  `);
}
export function down(pgm) {
  pgm.dropTable('call_diagnostic_events');
  pgm.dropTable('service_heartbeats');
}
