"""Owner-only one-time import. No customer rows, keys or tokens are printed."""
from pathlib import Path
import datetime,hashlib,json,time
from urllib.request import Request,urlopen

folder=Path(__file__).resolve().parent
config=json.loads((folder/'publisher.json').read_text())
path=folder/'licenses.json';before=path.read_bytes();rows=json.loads(before)
def api(endpoint,data):
    request=Request(config['server_url']+endpoint,data=json.dumps(data).encode(),headers={'Authorization':'Bearer '+config['admin_token'],'Content-Type':'application/json','User-Agent':'PN-Owner-Register-Import'})
    with urlopen(request,timeout=30) as response:return json.load(response)
imported=[]
for row in rows:
    row=dict(row);key=row['license_key'].strip().upper();kh=hashlib.sha256(key.encode()).hexdigest()
    cloud=api('/admin/register-get',{'key_hash':kh})['row']
    if cloud is None:
        if row.get('expires_utc'):
            d=datetime.datetime.fromisoformat(row['expires_utc'].replace('Z','+00:00'))
            if d.tzinfo is None:d=d.replace(tzinfo=datetime.timezone.utc)
            row['expires_utc']=d.astimezone(datetime.timezone.utc).isoformat().replace('+00:00','Z')
        cloud=api('/admin/register-import',{'row':row,'expected_revision':None})['row']
    imported.append(cloud)
if path.read_bytes()==before:
    backup=folder/('licenses.before-cloud-'+time.strftime('%Y%m%d-%H%M%S',time.gmtime())+'.json');backup.write_bytes(before)
    path.write_text(json.dumps(imported,indent=2),encoding='utf-8')
    saved='local register and private cloud'
else:
    (folder/'licenses.cloud-imported.json').write_text(json.dumps(imported,indent=2),encoding='utf-8')
    saved='private cloud; local file changed during import and was preserved'
print(json.dumps({'rows':len(imported),'saved':saved,'license_policies_changed':False}))
