"""Owner-only license manager. Keep publisher.json private, outside customer apps."""
from pathlib import Path
import csv,datetime,hashlib,json,secrets,sys,threading,queue,webbrowser
from urllib.request import Request,urlopen
from urllib.error import HTTPError
import tkinter as tk
from tkinter import ttk,filedialog,messagebox

FEATURES={'base':'Piano, rhythm, voice and exports','lyrics':'Words / Roman lyrics','chords':'Basic chord transcription','melody':'Musical note transcription','lessons':'Partner lessons / comparison'}
PURCHASE_FIELDS=['email','license_kind','amount_paid_minor','currency','paid_at','transaction_id','payment_provider']
HEADERS=[*PURCHASE_FIELDS,'license_id','license_key','customer','status','expires_utc','max_devices','limit_mode','max_public_ips','max_activations',*FEATURES,'notes']

FIELD_HELP={
 'email':'Optional purchaser/contact email. For children, use a parent or teacher contact where appropriate. Storing this address does not send email.',
 'amount_paid_minor':'Amount in the currency minor unit: for USD/INR, 1999 means 19.99. Blank means unknown/not recorded; 0 means free. Currency is required with an amount.',
 'paid_at':'Payment timestamp with timezone, for example 2026-12-28T22:00:00Z. Payment details are matching metadata, not proof of payment. Demo payment fields may be blank.',
 'license_kind':'Individual is the usual purchaser license. Demo can omit payment/contact details. This label does not override the features, expiry or limits you choose.',
 'limit_mode':'Choose which limit applies: public_ips counts registered internet connections; installations uses the older active-installation limit. Only the chosen method is enforced, plus the separate lifetime allowance.',
 'max_devices':'Legacy mode only. Maximum activated installation IDs at once, not currently open apps. Deactivating an installation frees a slot. Ignored when public_ips is selected. Shared public demos bypass this legacy limit.',
 'max_public_ips':'Public-IP mode only. Maximum registered public internet addresses. Multiple devices on one Wi-Fi may share an IP; travel, VPNs or ISP changes may add an IP. Slots remain until you release them in Networks / usage. Ignored in legacy mode.',
 'max_activations':'Applies with either method. Lifetime number of distinct saved installation IDs. A reinstall/restore that loses the ID counts again; normal updates keep the ID. Deactivation does not reset this count. 0 means unlimited. Example: 2 IPs + lifetime 5 permits at most 5 installation IDs across 2 registered networks.'
}

def list_limits(row):
    mode=row.get('limit_mode') or 'installations'
    return ('Public IPs' if mode=='public_ips' else 'Active installations',
            row.get('max_devices',2) if mode=='installations' else 'Ignored',
            row.get('max_public_ips',2) if mode=='public_ips' else 'Ignored',
            'Unlimited' if str(row.get('max_activations') or 0)=='0' else row['max_activations'])

def record(row):
    key=str(row['license_key']).strip().upper()
    if not key.startswith('PN-') or len(key)<32:raise ValueError('Use a generated PN license key.')
    expiry=row.get('expires_utc','').strip()
    return {'key_hash':hashlib.sha256(key.encode()).hexdigest(),'license_id':row['license_id'].strip(),'status':'revoked' if row['status']=='suspended' else row['status'],'features':[f for f in FEATURES if str(row.get(f,'')).lower() in ('true','yes','1','on')],
            'max_devices':int(row['max_devices']),'limit_mode':row.get('limit_mode') or 'installations','max_public_ips':int(row.get('max_public_ips') or 2),'max_activations':int(row.get('max_activations') or 0),'expiry':datetime.datetime.fromisoformat(expiry.replace('Z','+00:00')).replace(tzinfo=datetime.timezone.utc).timestamp() if expiry else None}

def publish(config,row):
    req=Request(config['server_url']+'/admin/manage-license',data=json.dumps({'row':row,'expected_revision':row.get('_cloud_revision'),'operation':'update' if row.get('_editing_existing') else 'create'}).encode(),headers={'User-Agent':'PianoLetterRecorder/8.17','Content-Type':'application/json','Authorization':'Bearer '+config['admin_token']},method='POST')
    try:
        with urlopen(req,timeout=20) as r:result=json.loads(r.read(16384))
    except HTTPError as e:
        try:message=json.loads(e.read(16384)).get('error','License update failed')
        except Exception:message='License update failed. Check the connection and reload the cloud register.'
        raise RuntimeError(message) from None
    if not result.get('saved'):raise RuntimeError('Server did not confirm the license.')
    return result

class Manager(tk.Tk):
    def __init__(self,folder=None):
        super().__init__();self.title('PN License Manager - Owner only');self.geometry('1040x850');self.minsize(850,650)
        base=Path(sys.executable).parent if getattr(sys,'frozen',False) else Path(__file__).parent
        self.folder=Path(folder) if folder else next((p for p in (base,*base.parents) if (p/'publisher.json').is_file()),base)
        self.config=json.loads((self.folder/'publisher.json').read_text());self.path=self.folder/'licenses.json'
        self.rows=json.loads(self.path.read_text()) if self.path.exists() else [];self.messages=queue.SimpleQueue();self.active=False;self.editing_key=None;self.locked=[]
        outer=ttk.Frame(self);outer.pack(fill='both',expand=True);canvas=tk.Canvas(outer,highlightthickness=0);scroll=ttk.Scrollbar(outer,orient='vertical',command=canvas.yview);canvas.configure(yscrollcommand=scroll.set);scroll.pack(side='right',fill='y');canvas.pack(fill='both',expand=True);frame=ttk.Frame(canvas,padding=16);window=canvas.create_window(0,0,window=frame,anchor='nw');frame.bind('<Configure>',lambda e:canvas.configure(scrollregion=canvas.bbox('all')));canvas.bind('<Configure>',lambda e:canvas.itemconfigure(window,width=e.width))
        header=ttk.Frame(frame);header.pack(fill='x');ttk.Label(header,text='PN License Manager',font=('Segoe UI',18,'bold')).pack(side='left');ttk.Button(header,text='? Help',command=self.help).pack(side='right');ttk.Button(header,text='Private web manager',command=lambda:webbrowser.open(self.config.get('manager_url','https://pn-license-manager.piano-lessons-84b215718d.workers.dev/'))).pack(side='right',padx=6)
        ttk.Label(frame,text='Create a key, choose features, then Publish to server. Give only that key to the user.').pack(anchor='w',pady=5)
        search=ttk.Frame(frame);search.pack(fill='x',pady=5);ttk.Label(search,text='Find license / name / email / transaction').pack(side='left');self.search=tk.StringVar(self);ttk.Entry(search,textvariable=self.search).pack(side='left',fill='x',expand=True,padx=8)
        listing=ttk.Frame(frame);listing.pack(fill='x')
        self.tree=ttk.Treeview(listing,columns=('id','customer','email','transaction','status','features','method','active_limit','ip_limit','lifetime_limit'),show='headings',height=6)
        for name,label,width in [('id','License ID',140),('customer','Customer',150),('email','Purchaser email',210),('transaction','Transaction ID',180),('status','Status',80),('features','Features',160),('method','Limit method',135),('active_limit','Active limit (legacy)',140),('ip_limit','Public-IP limit',110),('lifetime_limit','Lifetime installs/restores',170)]:self.tree.heading(name,text=label);self.tree.column(name,width=width,stretch=False)
        self.tree.pack(fill='x');horizontal=ttk.Scrollbar(listing,orient='horizontal',command=self.tree.xview);horizontal.pack(fill='x');self.tree.configure(xscrollcommand=horizontal.set);self.tree.bind('<<TreeviewSelect>>',self.select)
        ttk.Label(frame,text='Select a saved license above to edit it below. Scroll the list horizontally to see all limits. Edit fields, then Publish to server; typing alone does not save changes.',wraplength=950).pack(anchor='w',pady=5)
        actions=ttk.Frame(frame);actions.pack(fill='x',pady=5);ttk.Label(actions,text='Action:').pack(side='left')
        self.editor_mode=tk.StringVar(self,value='existing' if self.rows else 'new');self.action_buttons=[]
        for label,value,command in [('Update existing license','existing',self.choose_existing),('Create new license','new',self.new)]:
            b=ttk.Radiobutton(actions,text=label,value=value,variable=self.editor_mode,command=command);b.pack(side='left',padx=8);self.action_buttons.append(b)
        self.edit_label=tk.StringVar(self);ttk.Label(frame,textvariable=self.edit_label,font=('Segoe UI',10,'bold')).pack(anchor='w')
        grid=ttk.Frame(frame);grid.pack(fill='x',pady=10);self.fields={};self.entries={}
        for i,(key,label) in enumerate([('license_id','License ID'),('license_key','License key'),('customer','Purchaser name / label'),('email','Purchaser / contact email'),('license_kind','License kind'),('amount_paid_minor','Amount paid (minor units, optional)'),('currency','Currency code (USD, INR, etc.)'),('paid_at','Payment date/time (UTC or timezone)'),('transaction_id','Transaction ID'),('payment_provider','Payment provider'),('status','Status'),('expires_utc','Expiry (UTC date, optional)'),('limit_mode','Limit method'),('max_devices','Active installations (legacy mode)'),('max_public_ips','Maximum registered public IPs'),('max_activations','Lifetime installations/restores (0 = unlimited)'),('notes','Private notes')]):
            ttk.Label(grid,text=label).grid(row=i*2,column=0,sticky='nw',pady=3);v=tk.StringVar(self);self.fields[key]=v
            if key=='limit_mode':
                entry=ttk.Frame(grid);self.limit_radios=[]
                for text,value in [('Registered public IPs','public_ips'),('Active installations (legacy)','installations')]:
                    b=ttk.Radiobutton(entry,text=text,value=value,variable=v);b.pack(side='left',padx=4);self.limit_radios.append(b)
            else:entry=ttk.Combobox(grid,textvariable=v,values=('individual','demo') if key=='license_kind' else ('active','draft','revoked'),state='readonly') if key in ('status','license_kind') else ttk.Entry(grid,textvariable=v,width=65)
            entry.grid(row=i*2,column=1,sticky='ew',padx=8);grid.columnconfigure(1,weight=1);self.entries[key]=entry
            if key in FIELD_HELP:
                ttk.Label(grid,text=FIELD_HELP[key],wraplength=600,foreground='#475569').grid(row=i*2+1,column=1,sticky='w',padx=8,pady=(0,7));ttk.Button(grid,text='?',width=3,command=lambda field=key:self.field_help(field)).grid(row=i*2,column=2,padx=3)
        self.limit_widgets={}
        for key in ('max_devices','max_public_ips'):
            row=int(self.entries[key].grid_info()['row']);self.limit_widgets[key]=grid.grid_slaves(row=row)+grid.grid_slaves(row=row+1)
        self.fields['limit_mode'].trace_add('write',self.update_limit_fields)
        self.flags={};self.feature_buttons=[];row=ttk.LabelFrame(frame,text='Included features - choose any combination',padding=6);row.pack(fill='x')
        for key,label in FEATURES.items():
            v=tk.BooleanVar(self,value=True);self.flags[key]=v;b=ttk.Checkbutton(row,text=key.title(),variable=v);b.pack(side='left',padx=6);self.feature_buttons.append(b)
        ttk.Button(row,text='?',width=3,command=lambda:self.field_help('features')).pack(side='right')
        row=ttk.Frame(frame);row.pack(fill='x',pady=12)
        self.save_button=ttk.Button(row,text='Publish to server',command=self.save);self.save_button.pack(side='left',padx=3)
        for label,command in [('Load cloud register',self.load_cloud),('Copy key',lambda:self.copy()),('Export CSV',self.export_csv),('Import CSV',self.import_csv),('Open register',lambda:webbrowser.open('https://docs.google.com/spreadsheets/d/1DGwpkRt1G2oK_4e8N8SAs0bAYpmUmgWDwOBJZ3ZEcc8/edit'))]:ttk.Button(row,text=label,command=command).pack(side='left',padx=3)
        self.status=tk.StringVar(self,value='Ready. Owner credentials stay on this computer.');ttk.Label(frame,textvariable=self.status,wraplength=840).pack(anchor='w')
        ttk.Button(frame,text='Browse all license access - search / group',command=self.access_browser).pack(anchor='w',pady=5)
        ttk.Button(frame,text='View activated installations / versions',command=self.installations).pack(anchor='w',pady=5)
        ttk.Label(frame,text='Base = instruments/audio/edit/export; Lyrics = words; Chords = chord reference; Melody = note reference; Lessons = two-player sync/comparison.\nExisting users click Refresh license after feature changes. Upgrading with a different key: Activate / upgrade license in the app.\nThe Sheet is a register. To publish Sheet edits, download its Licenses tab as CSV and Import CSV here.',wraplength=840).pack(anchor='w',pady=9)
        ttk.Button(frame,text='Selected license: networks / usage / CSV',command=self.usage).pack(anchor='w',pady=5);ttk.Label(frame,text='public_ips counts registered internet connections, not devices. Normal updates keep the installation ID. Lifetime allowance counts new installation IDs, including restores that lose the saved ID. Purchaser and payment details stay in your private cloud register. Payment/email fields are optional for demos; email delivery requires a separate mail service.',wraplength=940).pack(anchor='w');self.refresh();self.search.trace_add('write',lambda *_:self.refresh())
        if self.rows:self.choose_existing()
        else:self.new()
        self.after(100,self.pump)
    def identity_state(self,existing):
        for key in ('license_id','license_key'):self.entries[key].configure(state='readonly' if existing else 'normal')
    def choose_existing(self):
        if self.active:return
        if not self.rows:return self.new()
        if not self.tree.get_children():self.search.set('')
        if not self.tree.selection():self.tree.selection_set(self.tree.get_children()[0])
        self.select()
    def field_help(self,key):
        text=FIELD_HELP.get(key)
        if key=='features':text='Tick every feature this license should include; several can be enabled together.\n\n'+'\n'.join(k.title()+': '+v for k,v in FEATURES.items())+'\n\nTo upgrade: select the existing license, tick the additional features, then Update existing license. The key stays unchanged. Unticking a feature removes it after the next license refresh. Customers click Refresh license in the app. No reinstall or new key is needed.'
        messagebox.showinfo('License help',text,parent=self)
    def help(self):
        messagebox.showinfo('Create or update a license','UPGRADE AN EXISTING LICENSE\nSelect it in the top list. Its saved settings load below and its key stays unchanged. Tick additional features or edit its limits/expiry, then click Update existing license. A successful response saves your register and updates the server. The user clicks Refresh license; cached offline access may continue until its lease expires.\n\nCREATE A NEW LICENSE\nChoose Create new license. This generates a separate key. Choose features and limits, then Create and publish license.\n\nLIMITS\nChoose exactly one radio option: Registered public IPs OR Active installations (legacy). Only its corresponding limit is used. The lifetime installations/restores allowance applies separately to either option; 0 means unlimited. Lowering a limit does not delete existing registrations.\n\nCLOUD REGISTER\nThe private web manager and this version share the cloud register. Click Load cloud register before editing an existing license to get its latest revision. Conflicting saves are rejected; load the latest cloud row before retrying. Private web manager opens your owner-only Cloudflare page.\n\nClick the ? next to a field or Features for details. Multiple feature checkboxes can be selected together.',parent=self)
    def lock_editor(self):
        widgets=[v for k,v in self.entries.items() if k!='limit_mode']+self.limit_radios+self.feature_buttons+self.action_buttons+[self.save_button]
        self.locked=[(w,str(w.cget('state'))) for w in widgets]
        for w,_ in self.locked:w.configure(state='disabled')
    def unlock_editor(self):
        for w,state in self.locked:w.configure(state=state)
        self.locked=[];self.update_limit_fields()
    def update_limit_fields(self,*_):
        ip_mode=self.fields['limit_mode'].get()=='public_ips'
        self.entries['max_devices'].configure(state='disabled' if ip_mode else 'normal')
        self.entries['max_public_ips'].configure(state='normal' if ip_mode else 'disabled')
        for key in ('max_devices','max_public_ips'):
            visible=(key=='max_public_ips')==ip_mode
            for widget in self.limit_widgets[key]:
                if visible:widget.grid()
                else:widget.grid_remove()
    def refresh(self):
        self.tree.delete(*self.tree.get_children())
        query=self.search.get().strip().lower()
        for i,r in enumerate(self.rows):
            if query and not any(query in str(r.get(k,'')).lower() for k in ('license_id','license_key','customer','email','transaction_id','payment_provider')):continue
            self.tree.insert('','end',iid=str(i),values=(r['license_id'],r.get('customer',''),r.get('email',''),r.get('transaction_id',''),r['status'],', '.join(f for f in FEATURES if str(r.get(f,'')).lower() in ('true','1','yes')), *list_limits(r)))
    def new(self):
        if self.active:return
        self.editing_key=None;self.editor_mode.set('new');self.identity_state(False);self.edit_label.set('Creating a NEW license. Choose an existing license above to upgrade it instead.');self.save_button.configure(text='Create and publish license')
        self.tree.selection_remove(*self.tree.selection())
        for k,v in self.fields.items():v.set({'license_id':'PN-'+secrets.token_hex(4).upper(),'license_key':'PN-'+secrets.token_hex(16).upper(),'status':'active','max_devices':'2','limit_mode':'public_ips','max_public_ips':'2','max_activations':'0','license_kind':'individual'}.get(k,''))
        for v in self.flags.values():v.set(True)
    def select(self,event=None):
        if self.active:return
        selection=self.tree.selection()
        if not selection:return
        r=self.rows[int(selection[0])];self.editing_key=r['license_key'];self.editor_mode.set('existing');self.edit_label.set('Editing existing license: '+r['license_id']+' - keeps the same license key');self.save_button.configure(text='Update existing license')
        for k,v in self.fields.items():v.set('' if r.get(k) is None and k=='amount_paid_minor' else str(r.get(k,{'limit_mode':'installations','max_public_ips':2,'max_activations':0,'license_kind':'individual'}.get(k,''))))
        for k,v in self.flags.items():v.set(str(r.get(k,'')).lower() in ('true','1','yes'))
        self.identity_state(True)
    def current(self):
        original=next((r for r in self.rows if r['license_key']==self.editing_key),{})
        row={**original,**{k:v.get().strip() for k,v in self.fields.items()},**{k:v.get() for k,v in self.flags.items()}}
        amount=row['amount_paid_minor'];row['amount_paid_minor']=None if not amount else int(amount) if amount.isdecimal() else amount
        row['currency']=row['currency'].upper()
        return row
    def usage(self):
        from owner_usage import UsageWindow
        row=self.current()
        if not row.get('license_key'):return self.status.set('Select a license first.')
        UsageWindow(self,row)
    def installations(self):
        if self.active:return
        self.active=True;self.status.set('Loading installation versions...')
        def run():
            try:
                req=Request(self.config['server_url']+'/admin/licenses',data=b'{}',headers={'User-Agent':'PianoLetterRecorder/8.17','Content-Type':'application/json','Authorization':'Bearer '+self.config['admin_token']},method='POST')
                with urlopen(req,timeout=20) as r:data=json.loads(r.read())
                lines=[]
                for row in data['licenses']:
                    lines.append(row['license_id']+' ('+row['status']+')')
                    for seat in row.get('installations',[]):
                        seen=datetime.datetime.fromtimestamp(seat['last_seen'],datetime.timezone.utc).isoformat();lines.append('  Computer '+seat['installation'][:10]+' | version '+seat['version']+' | last seen '+seen)
                self.messages.put(('installations','\n'.join(lines)))
            except Exception as e:self.messages.put(([],str(e)))
        threading.Thread(target=run,daemon=True).start()
    def work(self,rows):
        if self.active:return
        try:
            for row in rows:
                if 'amount_paid_minor' in row and isinstance(row['amount_paid_minor'],str):row['amount_paid_minor']=int(row['amount_paid_minor']) if row['amount_paid_minor'].strip() else None
                record(row)
        except Exception as e:return messagebox.showerror('Check license',str(e),parent=self)
        self.active=True;self.lock_editor();self.status.set('Publishing in the background...')
        def run():
            completed=[]
            try:
                for row in rows:
                    result=publish(self.config,row);completed.append(result.get('row',row))
                self.messages.put((completed,None))
            except Exception as e:self.messages.put((completed,str(e)))
        threading.Thread(target=run,daemon=True).start()
    def save(self):
        row=self.current()
        if self.editor_mode.get()=='existing' and (not self.editing_key or row['license_key']!=self.editing_key):return self.status.set('Select the existing license in the top list before updating.')
        row['_editing_existing']=bool(self.editing_key);self.work([row])
    def pump(self):
        while not self.messages.empty():
            rows,error=self.messages.get();self.active=False;self.unlock_editor()
            if rows=='cloud-register':
                if self.path.exists():
                    backup=self.path.with_name('licenses.backup-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d-%H%M%S')+'.json');backup.write_bytes(self.path.read_bytes())
                self.rows=error;self.path.write_text(json.dumps(self.rows,indent=2));self.refresh();self.choose_existing();self.status.set('Cloud register loaded. A backup of the previous local register was saved.');continue
            if rows=='installations':
                w=tk.Toplevel(self);w.title('Activated installations / versions');text=tk.Text(w,width=105,height=22,wrap='word');text.pack(fill='both',expand=True);text.insert('end',error);text.configure(state='disabled');self.status.set('Installations loaded. Random computer IDs are used; recordings are not uploaded.');continue
            for row in rows:
                existing=next((r for r in self.rows if r['license_key']==row['license_key']),None)
                if existing:existing.update(row)
                else:self.rows.append(row)
            self.path.write_text(json.dumps(self.rows,indent=2));self.refresh()
            if rows:
                index=next(i for i,r in enumerate(self.rows) if r['license_key']==rows[-1]['license_key']);self.search.set('');self.tree.selection_set(str(index));self.tree.see(str(index));self.select()
            self.status.set(f'{len(rows)} license(s) saved locally and published to server. The top list now shows saved limits. Users get the new policy on their next online license check or Refresh license; cached offline access may continue until its signed lease expires.' if error is None else f'{len(rows)} published before error: {error}')
        self.after(100,self.pump)
    def load_cloud(self):
        if self.active:return
        if not messagebox.askyesno('Load cloud register','Load the latest cloud register? This replaces the current form and local register. A local backup will be saved first; unpublished edits in the form are not included.',parent=self):return
        self.active=True;self.lock_editor();self.status.set('Loading the private Cloudflare register…')
        def run():
            try:
                rows=[];after=None
                while True:
                    req=Request(self.config['server_url']+'/admin/register-list',data=json.dumps({'after':after} if after else {}).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer '+self.config['admin_token']},method='POST')
                    with urlopen(req,timeout=30) as response:data=json.load(response)
                    rows.extend(data['rows']);after=data.get('next')
                    if not after:break
                self.messages.put(('cloud-register',rows))
            except Exception:self.messages.put(([],'Cloud register could not be loaded. Local rows were kept.'))
        threading.Thread(target=run,daemon=True).start()
    def access_browser(self):
        from owner_access import AccessBrowser
        AccessBrowser(self)
    def copy(self):self.clipboard_clear();self.clipboard_append(self.fields['license_key'].get());self.status.set('Key copied. Do not share owner credentials.')
    def export_csv(self):
        path=filedialog.asksaveasfilename(parent=self,defaultextension='.csv',initialfile='PN licenses.csv')
        if not path:return
        with open(path,'w',newline='',encoding='utf-8-sig') as f:w=csv.DictWriter(f,HEADERS);w.writeheader();w.writerows({h:r.get(h,'') for h in HEADERS} for r in self.rows)
        self.status.set('CSV saved for your private register. Customer apps do not need this file.')
    def import_csv(self):
        path=filedialog.askopenfilename(parent=self,filetypes=[('CSV','*.csv')])
        if not path:return
        try:
            with open(path,newline='',encoding='utf-8-sig') as f:data=list(csv.reader(f))
            start=next(i for i,r in enumerate(data) if 'license_key' in r and 'status' in r);rows=[dict(zip(data[start],r)) for r in data[start+1:]]
            rows=[{**r,'_editing_existing':any(x['license_key']==r.get('license_key') for x in self.rows)} for r in rows if r.get('license_key','').startswith('PN-')]
            known={r['license_key']:r for r in self.rows}
            for r in rows:
                if r['license_key'] in known:r['_cloud_revision']=known[r['license_key']].get('_cloud_revision')
            if messagebox.askyesno('Publish registry',f'Publish {len(rows)} license rows and their feature/status changes?',parent=self):self.work(rows)
        except Exception as e:messagebox.showerror('Import failed',str(e),parent=self)

if __name__=='__main__':
    if '--self-test' in sys.argv:
        import tempfile
        from owner_usage import safe_cell
        from owner_access import AccessBrowser,filtered_groups
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as folder:
            Path(folder,'publisher.json').write_text(json.dumps({'server_url':'https://example.invalid','admin_token':'fixture'}))
            app=Manager(folder);app.withdraw();row=record(app.current());assert row['limit_mode']=='public_ips' and row['max_public_ips']==2 and row['max_activations']==0;assert safe_cell('=1')=="'=1"
            with patch.object(AccessBrowser,'load'):
                window=AccessBrowser(app);window.withdraw();window.render();window.close()
            assert list(filtered_groups([{'country':'XX'}],'XX','Country'))==['XX']
            fixture=app.current();fixture['base']=True;fixture['lyrics']=False;app.rows=[fixture];app.refresh();app.choose_existing();app.flags['lyrics'].set(True)
            assert app.current()['license_key']==fixture['license_key'] and app.current()['lyrics'] and str(app.entries['license_key']['state'])=='readonly' and len(app.limit_radios)==2
            app.destroy()
        Path(sys.argv[sys.argv.index('--self-test')+1]).write_text(json.dumps({'owner_manager':True,'ip_limits':True,'lifetime_allowance':True,'private_usage_view':True,'safe_csv':True,'search_group_popup':True,'existing_license_upgrade':True,'radio_limits_and_help':True}))
    else:Manager().mainloop()

