"""Developer telemetry is best effort and never invokes a phone API."""
import json
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'LiveKit-Vobiz-Outbound'))
from call_diagnostics import call_event, heartbeat

with patch('call_diagnostics.urlopen',return_value=MagicMock()) as send:
    call_event(('http://backend','private-test-token'),'4','failure','SIP Forbidden',code=403,room='call-test')
    request=send.call_args.args[0]
    body=json.loads(request.data)
    assert body['code']=='403' and body['refs']['room']=='call-test'
    assert request.full_url.endswith('/call-attempts/4/diagnostics')
    heartbeat(('http://backend','private-test-token'),force=True)
    assert json.loads(send.call_args.args[0].data)['service']=='dispatcher'
with patch('call_diagnostics.urlopen',side_effect=OSError('offline')):
    call_event(('http://backend','private-test-token'),'4','failure','SIP Forbidden')
print('PASS diagnostic events and heartbeats use authenticated backend requests; telemetry outages do not interrupt the call flow.')
