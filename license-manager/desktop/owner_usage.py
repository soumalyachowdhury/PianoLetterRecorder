"""Private owner usage view. Never include this module in customer installers."""
import csv,datetime,hashlib,json,queue,threading
import tkinter as tk
from tkinter import ttk,filedialog,messagebox
from urllib.request import Request,urlopen

def utc(value):
    return datetime.datetime.fromtimestamp(value,datetime.timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC') if value else 'not recorded'
def safe_cell(value):
    value=str(value if value is not None else '')
    return "'"+value if value.startswith(('=','+','-','@','\t','\r')) else value
def report_rows(data):
    for row in data.get('installations',[]):
        networks=row.get('networks') or [];latest=networks[-1] if networks else row.get('last_license_network') or {}
        yield {'installation_id':row['installation'],'platform':row.get('platform','unknown'),'version':row.get('version','unknown'),
               'active_license_seat':row.get('active',False),'first_seen_utc':utc(row.get('first_seen')),'last_check_utc':utc(row.get('last_license_check')),'last_used_utc':utc(row.get('last_used')),
               'sessions':row.get('session_starts',0),'foreground_minutes':round(row.get('foreground_seconds',0)/60,2),'active_minutes':round(row.get('active_seconds',0)/60,2),
               'successful_license_calls':sum(row.get(k,0) for k in ('activation_count','refresh_count','deactivation_count')),'activations':row.get('activation_count',0),'refreshes':row.get('refresh_count',0),'verified_update_downloads':row.get('update_downloads',0),
               'latest_ip':latest.get('ip','not shared'),'approx_city':latest.get('city','not shared'),'region':latest.get('region',''),'country':latest.get('country',''),'usage_shared':row.get('usage_consent',False)}

class UsageWindow(tk.Toplevel):
    def __init__(self,manager,row):
        super().__init__(manager);self.manager=manager;self.row=row;self.kh=hashlib.sha256(row['license_key'].strip().upper().encode()).hexdigest();self.items=[];self.next=None;self.busy=False;self.queue=queue.SimpleQueue();self.closed=False
        self.title('License networks and usage - '+row['license_id']);self.geometry('1180x740');self.minsize(800,550)
        frame=ttk.Frame(self,padding=12);frame.pack(fill='both',expand=True)
        ttk.Label(frame,text=row['license_id']+'  '+row.get('customer',''),font=('Segoe UI',15,'bold')).pack(anchor='w')
        self.summary=tk.StringVar(self,value='Loading…');ttk.Label(frame,textvariable=self.summary,wraplength=1100).pack(anchor='w',pady=8)
        buttons=ttk.Frame(frame);buttons.pack(fill='x');ttk.Button(buttons,text='Refresh',command=lambda:self.load(False)).pack(side='left');ttk.Button(buttons,text='Load next installations',command=lambda:self.load(True)).pack(side='left',padx=5);ttk.Button(buttons,text='Export all usage CSV',command=self.export).pack(side='left');ttk.Button(buttons,text='Release selected network',command=self.release).pack(side='left',padx=5)
        notebook=ttk.Notebook(frame);notebook.pack(fill='both',expand=True,pady=10)
        self.tables={}
        columns={'installations':('installation','platform / version','last check UTC','last used UTC','sessions','foreground min','active min','license calls','refreshes','updates','latest license IP','approx city','region','country','sharing'),
                 'networks':('network identifier','public IP','approx city','region','country','first seen UTC','last check UTC'),
                 'daily':('day UTC','sessions','foreground min','active min','updates','shared networks')}
        for name,cols in columns.items():
            tab=ttk.Frame(notebook);notebook.add(tab,text=name.title());tree=ttk.Treeview(tab,columns=cols,show='headings');vertical=ttk.Scrollbar(tab,orient='vertical',command=tree.yview);horizontal=ttk.Scrollbar(tab,orient='horizontal',command=tree.xview);tree.configure(yscrollcommand=vertical.set,xscrollcommand=horizontal.set)
            vertical.pack(side='right',fill='y');horizontal.pack(side='bottom',fill='x');tree.pack(fill='both',expand=True)
            for col in cols:tree.heading(col,text=col);tree.column(col,width=160,stretch=False)
            self.tables[name]=tree
        self.tables['installations'].bind('<<TreeviewSelect>>',self.daily)
        ttk.Label(frame,text='MAC addresses are not collected. Installation IDs are not physical-device counts. Public IPs identify networks; city is approximate. Optional usage is off unless the user opts in. Initial website downloads and offline use are not inferred. IP/location details: 30 days; daily rows: 90 days. Counts begin when reporting is introduced.',wraplength=1100).pack(anchor='w')
        self.status=tk.StringVar(self);ttk.Label(frame,textvariable=self.status).pack(anchor='w',pady=5)
        self.protocol('WM_DELETE_WINDOW',self.close);self.job=self.after(100,self.pump);self.load(False)
    def api(self,path,data):
        req=Request(self.manager.config['server_url']+path,data=json.dumps(data).encode(),headers={'Content-Type':'application/json','User-Agent':'PN-License-Manager/2','Authorization':'Bearer '+self.manager.config['admin_token']},method='POST')
        with urlopen(req,timeout=30) as r:return json.load(r)
    def work(self,fn,kind):
        if self.busy:return
        self.busy=True;self.status.set('Working…')
        def run():
            try:self.queue.put((kind,fn()))
            except Exception as e:self.queue.put(('error',str(e)))
        threading.Thread(target=run,daemon=True).start()
    def load(self,more=False):
        if more and not self.next:return self.status.set('All installation rows are loaded.')
        if not more:self.items=[]
        self.work(lambda:self.api('/admin/usage',{'key_hash':self.kh,**({'after':self.next} if more else {})}),'report')
    def render(self,data):
        self.next=data.get('next');self.items.extend(data['installations']);totals=data.get('totals') or {};policy=data['license'];mode=policy['limit_mode'];limit=policy['max_public_ips'] if mode=='public_ips' else policy['max_devices'];registered=data['registered_networks'];self.networks=registered
        calls=data.get('requests') or {};self.summary.set(f"License requests: {calls.get('count',0)} | Last request: {utc(calls.get('last_seen'))} | Counted since: {utc(calls.get('first_seen'))} | Limit: {limit} {'public IPs / networks' if mode=='public_ips' else 'active installations'} | Registered networks: {len(registered)} | Known lifetime installations/restores: {totals.get('installations',0)} / {policy.get('max_activations') or 'unlimited'} | Opt-in sessions: {totals.get('session_starts',0)} | Active minutes: {totals.get('active_seconds',0)/60:.1f}")
        for tree in (self.tables['installations'],self.tables['networks']):tree.delete(*tree.get_children())
        for row in report_rows({'installations':self.items}):
            self.tables['installations'].insert('','end',iid=row['installation_id'],values=(row['installation_id'],row['platform']+' / '+row['version'],row['last_check_utc'],row['last_used_utc'],row['sessions'],row['foreground_minutes'],row['active_minutes'],row['successful_license_calls'],row['refreshes'],row['verified_update_downloads'],row['latest_ip'],row['approx_city'],row['region'],row['country'],'on' if row['usage_shared'] else 'off'))
        for row in registered:self.tables['networks'].insert('','end',iid=row['id'],values=(row['id'],row.get('ip','not disclosed / expired'),row.get('city','not shared'),row.get('region',''),row.get('country',''),utc(row['first_seen']),utc(row['last_seen'])))
        self.status.set(f'{len(self.items)} installation rows loaded. Select one for daily details.')
    def daily(self,event=None):
        ids=self.tables['installations'].selection()
        if ids:self.work(lambda:self.api('/admin/usage',{'key_hash':self.kh,'installation':ids[0]}),'daily')
    def release(self):
        ids=self.tables['networks'].selection()
        if not ids:return self.status.set('Select a registered network first.')
        if messagebox.askyesno('Release network','Free this network slot? A computer using that network may register it again on its next license check. Lifetime activation history is kept.',parent=self):self.work(lambda:self.api('/admin/release-network',{'key_hash':self.kh,'network_id':ids[0]}),'released')
    def export(self):
        path=filedialog.asksaveasfilename(parent=self,defaultextension='.csv',initialfile=self.row['license_id']+'-usage.csv')
        if not path:return
        def run():
            rows=[];cursor=None
            while True:
                data=self.api('/admin/usage',{'key_hash':self.kh,**({'after':cursor} if cursor else {})});rows.extend({'license_id':self.row['license_id'],'customer_local':self.row.get('customer',''),**r} for r in report_rows(data));cursor=data.get('next')
                if not cursor:break
                if len(rows)>100000:raise ValueError('Report is too large; export smaller license groups.')
            fields=list(rows[0]) if rows else ['installation_id']
            with open(path,'w',newline='',encoding='utf-8-sig') as f:
                writer=csv.DictWriter(f,fields);writer.writeheader();writer.writerows({k:safe_cell(v) for k,v in row.items()} for row in rows)
            return len(rows)
        self.work(run,'exported')
    def pump(self):
        if self.closed:return
        while not self.queue.empty():
            kind,data=self.queue.get();self.busy=False
            if kind=='report':self.render(data)
            elif kind=='daily':
                tree=self.tables['daily'];tree.delete(*tree.get_children())
                for r in data['daily']:tree.insert('','end',values=(r['day'],r['session_starts'],round(r['foreground_seconds']/60,2),round(r['active_seconds']/60,2),r['update_downloads'],', '.join(n.get('ip','')+' '+n.get('city','') for n in r.get('networks',[]))))
                self.status.set('Daily usage loaded.')
            elif kind=='released':self.load(False)
            elif kind=='exported':self.status.set(f'Exported {data} installation rows. Keep the CSV private.')
            else:self.status.set('Could not finish: '+data)
        self.job=self.after(100,self.pump)
    def close(self):self.closed=True;self.after_cancel(self.job);self.destroy()
