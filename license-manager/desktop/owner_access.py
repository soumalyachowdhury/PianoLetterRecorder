"""Searchable private owner access browser; never ship with customer apps."""
import hashlib,json,queue,threading,tkinter as tk
from tkinter import ttk
from urllib.request import Request,urlopen
from owner_usage import report_rows,utc

GROUPS={'No grouping':None,'License':'license_id','City / town':'approx_city','Region / state':'region','Country':'country','Public IP':'latest_ip'}

def filtered_groups(rows,query,group):
    words=query.casefold().split();result={}
    for row in rows:
        hay=' '.join(str(v) for v in row.values()).casefold()
        if not all(w in hay for w in words):continue
        value=str(row.get(GROUPS.get(group),'') or 'Not shared / unavailable') if GROUPS.get(group) else 'All'
        result.setdefault(value,[]).append(row)
    return dict(sorted(result.items(),key=lambda item:item[0].casefold()))

class AccessBrowser(tk.Toplevel):
    def __init__(self,manager):
        super().__init__(manager);self.manager=manager;self.rows=[];self.reports={};self.events=queue.SimpleQueue();self.closed=False;self.busy=False;self.lookup={}
        self.title('License access - search and group');self.geometry('1250x760');self.minsize(850,540)
        box=ttk.Frame(self,padding=12);box.pack(fill='both',expand=True)
        controls=ttk.Frame(box);controls.pack(fill='x')
        ttk.Label(controls,text='Search').pack(side='left');self.query=tk.StringVar(self);ttk.Entry(controls,textvariable=self.query,width=38).pack(side='left',padx=6,fill='x',expand=True)
        ttk.Label(controls,text='Group by').pack(side='left');self.group=tk.StringVar(self,value='License');ttk.Combobox(controls,textvariable=self.group,values=list(GROUPS),state='readonly',width=19).pack(side='left',padx=6)
        self.refresh_button=ttk.Button(controls,text='Refresh from server',command=self.load);self.refresh_button.pack(side='left')
        self.summary=tk.StringVar(self,value='Loading…');ttk.Label(box,textvariable=self.summary,wraplength=1180).pack(anchor='w',pady=8)
        columns=('license','key','customer','installation','ip','city','region','country','calls','last','sessions','used')
        frame=ttk.Frame(box);frame.pack(fill='both',expand=True)
        self.tree=ttk.Treeview(frame,columns=columns,show='tree headings',selectmode='browse')
        y=ttk.Scrollbar(frame,orient='vertical',command=self.tree.yview);x=ttk.Scrollbar(frame,orient='horizontal',command=self.tree.xview);self.tree.configure(yscrollcommand=y.set,xscrollcommand=x.set)
        y.pack(side='right',fill='y');x.pack(side='bottom',fill='x');self.tree.pack(fill='both',expand=True)
        self.tree.heading('#0',text='Group');self.tree.column('#0',width=180,stretch=False)
        labels=('License ID','License number (private)','Customer (local)','Installation ID','Public IP','Approx city / town','Region / state','Country code','Successful license calls','Last successful license call UTC','Opt-in sessions','Last optional usage UTC')
        for col,label in zip(columns,labels):self.tree.heading(col,text=label);self.tree.column(col,width=180 if col!='key' else 310,stretch=False)
        self.detail=tk.StringVar(self,value='Select a row for the license request totals.');ttk.Label(box,textvariable=self.detail,wraplength=1180).pack(anchor='w',pady=8)
        ttk.Label(box,text='Location is approximate IP geolocation, shown only when shared. No street, postal/PIN address or GPS is inferred. Request totals include retries and denials; successful calls and optional usage sessions are separate. Empty fields are not guessed. License numbers are private: do not share screenshots publicly.',wraplength=1180).pack(anchor='w')
        self.tree.bind('<<TreeviewSelect>>',self.selected);self.query.trace_add('write',lambda *_:self.render());self.group.trace_add('write',lambda *_:self.render())
        self.protocol('WM_DELETE_WINDOW',self.close);self.job=self.after(100,self.pump);self.load()
    def api(self,path,data):
        req=Request(self.manager.config['server_url']+path,data=json.dumps(data).encode(),headers={'Authorization':'Bearer '+self.manager.config['admin_token'],'Content-Type':'application/json','User-Agent':'PN-License-Manager/3'})
        with urlopen(req,timeout=30) as r:return json.load(r)
    def load(self):
        if self.busy:return
        self.busy=True;self.refresh_button.configure(state='disabled');self.summary.set('Loading license access in the background…')
        local={hashlib.sha256(r['license_key'].strip().upper().encode()).hexdigest():dict(r) for r in self.manager.rows}
        def run():
            try:
                licenses=self.api('/admin/licenses',{})['licenses'];rows=[];reports={}
                for index,license in enumerate(licenses):
                    if self.closed:return
                    kh=license['key_hash'];cursor=None;meta=local.get(kh,{})
                    while True:
                        if self.closed:return
                        data=self.api('/admin/usage',{'key_hash':kh,**({'after':cursor} if cursor else {})});reports[kh]=data
                        for row in report_rows(data):rows.append({**row,'key_hash':kh,'license_id':license['license_id'],'license_key':meta.get('license_key','Not in local register'),'customer':meta.get('customer','')})
                        cursor=data.get('next')
                        if not cursor:break
                    self.events.put(('progress',f'Loaded {index+1} of {len(licenses)} licenses…'))
                self.events.put(('done',(rows,reports)))
            except Exception:
                self.events.put(('error','Could not load the report. Check the connection and owner configuration, then Refresh.'))
        threading.Thread(target=run,daemon=True).start()
    def render(self):
        self.tree.delete(*self.tree.get_children());self.lookup={}
        groups=filtered_groups(self.rows,self.query.get(),self.group.get());visible=0
        for label,rows in groups.items():
            parent=self.tree.insert('','end',text=f'{label} ({len(rows)})',open=True) if self.group.get()!='No grouping' else ''
            for r in rows:
                iid=self.tree.insert(parent,'end',values=(r['license_id'],r['license_key'],r['customer'],r['installation_id'],r['latest_ip'],r['approx_city'],r['region'],r['country'],r['successful_license_calls'],r['last_check_utc'],r['sessions'],r['last_used_utc']))
                self.lookup[iid]=r;visible+=1
        requests=sum((d.get('requests') or {}).get('count',0) for d in self.reports.values())
        last=max(((d.get('requests') or {}).get('last_seen',0) for d in self.reports.values()),default=0)
        self.summary.set(f'{visible} of {len(self.rows)} installation rows | {len(self.reports)} server licenses | Total licensing requests: {requests} | Latest licensing request: {utc(last)}. Search filters rows; these request totals cover all loaded licenses.')
    def selected(self,event=None):
        ids=self.tree.selection();row=self.lookup.get(ids[0]) if ids else None
        if not row:return
        d=self.reports[row['key_hash']];c=d.get('requests') or {}
        self.detail.set(f"{row['license_id']} | All license requests: {c.get('count',0)} (activate {c.get('activate',0)}, refresh {c.get('refresh',0)}, deactivate {c.get('deactivate',0)}) | Last request: {utc(c.get('last_seen'))} | Request counting began: {utc(c.get('first_seen'))}. Calls are not app openings; malformed/rate-limited requests are excluded. Older successful check times may not have been recorded separately.")
    def pump(self):
        if self.closed:return
        while not self.events.empty():
            kind,value=self.events.get()
            if kind=='done':self.rows,self.reports=value;self.busy=False;self.refresh_button.configure(state='normal');self.render()
            elif kind=='error':self.busy=False;self.refresh_button.configure(state='normal');self.summary.set(value)
            else:self.summary.set(value)
        self.job=self.after(100,self.pump)
    def close(self):self.closed=True;self.after_cancel(self.job);self.destroy()
