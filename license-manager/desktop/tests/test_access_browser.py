import json,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from owner_access import AccessBrowser,filtered_groups
from owner_usage import report_rows
from publisher import Manager,FIELD_HELP,list_limits

class AccessTests(unittest.TestCase):
    def test_existing_license_upgrade_keeps_identity_and_updates_one_saved_row(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as d:
            Path(d,'publisher.json').write_text(json.dumps({'server_url':'https://example.invalid','admin_token':'fixture'}))
            fixture={'license_id':'FIXTURE','license_key':'PN-'+'1'*32,'status':'active','max_devices':'2','limit_mode':'public_ips','max_public_ips':'3','max_activations':'6','base':True,'lyrics':False,'chords':False,'melody':False,'lessons':False,'public_demo':True}
            Path(d,'licenses.json').write_text(json.dumps([fixture]))
            a=Manager(d);a.withdraw()
            try:
                self.assertEqual(a.editor_mode.get(),'existing');self.assertEqual(a.editing_key,fixture['license_key'])
                self.assertEqual(str(a.entries['license_key']['state']),'readonly')
                self.assertEqual(len(a.limit_radios),2)
                a.flags['lyrics'].set(True);a.flags['chords'].set(True)
                with patch.object(a,'work') as work:
                    a.save();submitted=work.call_args.args[0][0]
                self.assertEqual(submitted['license_key'],fixture['license_key']);self.assertEqual(submitted['license_id'],fixture['license_id']);self.assertTrue(submitted['public_demo'])
                self.assertTrue(submitted['base'] and submitted['lyrics'] and submitted['chords'])
                a.messages.put(([submitted],None));a.pump()
                saved=json.loads(Path(d,'licenses.json').read_text());self.assertEqual(len(saved),1);self.assertTrue(saved[0]['lyrics']);self.assertEqual(a.tree.selection(),('0',))
                with patch('publisher.messagebox.showinfo') as info:
                    a.field_help('features');self.assertIn('No reinstall or new key',info.call_args.args[1])
                a.lock_editor();self.assertEqual(str(a.save_button['state']),'disabled');a.unlock_editor();self.assertEqual(str(a.entries['license_key']['state']),'readonly')
            finally:a.destroy()
    def test_policy_fields_explain_and_disable_unused_limit_without_losing_values(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d,'publisher.json').write_text(json.dumps({'server_url':'https://example.invalid','admin_token':'fixture'}))
            a=Manager(d);a.withdraw()
            try:
                self.assertEqual(str(a.entries['max_devices']['state']),'disabled')
                self.assertEqual(str(a.entries['max_public_ips']['state']),'normal')
                self.assertIn('normal updates',FIELD_HELP['max_activations'])
                a.fields['max_public_ips'].set('7');a.fields['limit_mode'].set('installations')
                self.assertEqual(str(a.entries['max_public_ips']['state']),'disabled')
                self.assertEqual(str(a.entries['max_devices']['state']),'normal')
                a.fields['limit_mode'].set('public_ips');self.assertEqual(a.fields['max_public_ips'].get(),'7')
                a.rows=[dict(a.current(),license_id='FIXTURE',license_key='PN-TEST',max_activations='5')];a.refresh()
                self.assertEqual(a.tree.item('0','values')[-4:],('Public IPs','Ignored','7','5'))
                self.assertEqual(list_limits({'max_activations':'0','limit_mode':'public_ips'})[-1],'Unlimited')
            finally:a.destroy()
    def test_search_all_terms_and_group_country_without_inventing_address(self):
        rows=[{'license_id':'L1','country':'IN','approx_city':'Kolkata','license_key':'PN-TEST'}, {'license_id':'L2','country':'GB','approx_city':'London'}]
        self.assertEqual(list(filtered_groups(rows,'kol PN-TEST','Country')),['IN'])
        self.assertEqual(filtered_groups(rows,'Kolkata London','Country'),{})
        self.assertEqual(list(filtered_groups([{}],'','City / town')),['Not shared / unavailable'])
    def test_calls_and_latest_license_time_are_distinct_from_optional_usage(self):
        row=next(report_rows({'installations':[{'installation':'test','last_seen':120,'last_license_check':60,'last_used':120,'activation_count':1,'refresh_count':2,'deactivation_count':1,'networks':[{'ip':'203.0.113.1','city':'Example','region':'State','country':'XX'}]}]}))
        self.assertEqual(row['successful_license_calls'],4)
        self.assertNotEqual(row['last_check_utc'],row['last_used_utc'])
        self.assertEqual(row['country'],'XX');self.assertNotIn('postal',row)
    def test_popup_renders_and_searches_without_network_or_owner_credentials(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as d:
            Path(d,'publisher.json').write_text(json.dumps({'server_url':'https://example.invalid','admin_token':'fixture'}))
            a=Manager(d);a.withdraw()
            try:
                with patch.object(AccessBrowser,'load'):
                    w=AccessBrowser(a);w.withdraw()
                r=next(report_rows({'installations':[{'installation':'fixture','last_license_check':60}]}))
                w.rows=[dict(r,key_hash='fixture',license_id='L1',license_key='PN-TEST',customer='')]
                w.reports={'fixture':{'requests':{'count':5,'last_seen':60,'first_seen':30}}}
                w.render();self.assertEqual(len(w.lookup),1)
                w.query.set('not-matching');self.assertEqual(len(w.lookup),0)
                w.query.set('PN-TEST');w.group.set('Country');self.assertEqual(len(w.lookup),1)
                w.tree.selection_set(next(iter(w.lookup)));w.selected();self.assertIn('All license requests: 5',w.detail.get())
                w.close()
            finally:a.destroy()

if __name__=='__main__':unittest.main()

class PurchaserEditorTests(unittest.TestCase):
    def test_purchaser_fields_roundtrip_search_and_demo_defaults(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as d:
            Path(d,'publisher.json').write_text(json.dumps({'server_url':'https://example.invalid','admin_token':'fixture'}))
            a=Manager(d);a.withdraw()
            try:
                self.assertEqual(a.fields['license_kind'].get(),'individual')
                self.assertIsNone(a.current()['amount_paid_minor'])
                for k,v in {'customer':'Example buyer','email':'buyer@example.invalid','amount_paid_minor':'1999','currency':'usd','paid_at':'2026-12-28T22:00:00Z','transaction_id':'TEST-TXN-123','payment_provider':'Test gateway','license_kind':'demo'}.items():a.fields[k].set(v)
                row=a.current();self.assertEqual(row['amount_paid_minor'],1999);self.assertEqual(row['currency'],'USD')
                row['base']=True;a.rows=[row];a.refresh();a.choose_existing()
                self.assertEqual(a.fields['email'].get(),'buyer@example.invalid');self.assertEqual(a.fields['amount_paid_minor'].get(),'1999')
                a.search.set('TEST-TXN-123');self.assertEqual(a.tree.get_children(),('0',))
                a.search.set('buyer@example.invalid');self.assertEqual(a.tree.get_children(),('0',))
                a.search.set('not-present');self.assertEqual(a.tree.get_children(),())
                a.choose_existing();self.assertEqual(a.search.get(),'')
                with patch.object(a,'work') as work:a.save();submitted=work.call_args.args[0][0]
                self.assertEqual(submitted['email'],row['email']);self.assertEqual(submitted['amount_paid_minor'],1999)
                self.assertEqual(submitted['license_key'],row['license_key'])
                a.messages.put(([submitted],None));a.pump();saved=json.loads(Path(d,'licenses.json').read_text())
                self.assertEqual(saved[0]['transaction_id'],'TEST-TXN-123')
                a.new();a.fields['license_kind'].set('demo');self.assertEqual(a.current()['email'],'');self.assertIsNone(a.current()['amount_paid_minor'])
            finally:a.destroy()
