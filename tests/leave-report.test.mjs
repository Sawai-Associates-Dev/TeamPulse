import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {filterLeaveReport,leaveReportCsv,leaveReportMetrics,leaveReportRows} from '../src/utils/leaveReport.js';

const policy={workingDays:[1,2,3,4,5],holidays:['2026-10-21']};
const records=[
 {id:'a',employeeId:'e1',employeeName:'Alice',type:'Earned',start:'2026-10-19',end:'2026-10-22',status:'approved',created:'2026-10-10T00:00:00Z'},
 {id:'b',employeeId:'e2',employeeName:'Bob',type:'Sick',start:'2026-10-24',end:'2026-10-24',status:'Pending',totalDays:'0.5',duration:'Half day',half:'First half'}
];

test('Leave Report normalizes legacy values and calculates working days using saved totals or policy',()=>{
 const report=leaveReportRows(records,policy);
 assert.equal(report[0].type,'Earned/Annual');assert.equal(report[0].status,'Approved');assert.equal(report[0].workingDays,3);assert.ok(report[0].appliedDate);
 assert.equal(report[1].workingDays,0.5);
});

test('Leave Report filters employees, statuses, types, and overlapping date ranges',()=>{
 const report=leaveReportRows(records,policy);
 assert.deepEqual(filterLeaveReport(report,{employeeId:'e1'}).map(row=>row.id),['a']);
 assert.deepEqual(filterLeaveReport(report,{status:'approved'}).map(row=>row.id),['a']);
 assert.deepEqual(filterLeaveReport(report,{type:'Earned/Annual'}).map(row=>row.id),['a']);
 assert.deepEqual(filterLeaveReport(report,{fromDate:'2026-10-22',toDate:'2026-10-23'}).map(row=>row.id),['a']);
 assert.deepEqual(filterLeaveReport(report,{fromDate:'2026-10-23',toDate:'2026-10-22'}),[]);
});

test('Leave Report metrics and CSV export use only the filtered rows and neutralize formulas',()=>{
 const report=leaveReportRows([{...records[0],employeeName:'=IMPORTXML("bad")'}],policy);
 const metrics=leaveReportMetrics(report,policy);
 assert.equal(metrics.totalRequests,1);assert.equal(metrics.approvedDays,3);assert.equal(metrics.leaveBalance,'Not Configured');
 const csv=leaveReportCsv(report,policy);
 assert.match(csv,/"Employee name","Employee ID"/);assert.match(csv,/'=IMPORTXML\(""bad""\)/);assert.match(csv,/\r\n/);
});

test('Leave Report and existing Messages and Meetings entry points remain connected',()=>{
 const app=fs.readFileSync('src/App.jsx','utf8'),messages=fs.readFileSync('src/pages/Messages.jsx','utf8'),messenger=fs.readFileSync('src/components/Messenger.jsx','utf8'),overview=fs.readFileSync('src/pages/Overview.jsx','utf8');
 assert.match(app,/Leave Report':'\/leave-report'/);assert.match(app,/page==='Leave Report'&&<LeaveReport role=\{role\}/);
 assert.match(app,/request\('sessionActivity'\)/);assert.match(app,/pointerdown','pointermove','keydown'/);
 assert.match(messages,/<Messenger me=\{me\}/);assert.match(messenger,/messageSnapshot/);assert.match(messenger,/sendMessage/);
 assert.match(overview,/Morning meeting/);assert.match(overview,/EOD meeting/);assert.match(overview,/https:\/\/meet\.google\.com\//);
});

test('Apps Script deployment preserves every scope and web-app setting from the supplied backup manifest',()=>{
 const original=JSON.parse(fs.readFileSync('AppsScript_Backup/appscript','utf8')),manifest=JSON.parse(fs.readFileSync('apps-script/appsscript.json','utf8'));
 assert.ok(original.oauthScopes.every(scope=>manifest.oauthScopes.includes(scope)));
 assert.equal(manifest.webapp.access,original.webapp.access);
 assert.equal(manifest.webapp.executeAs,original.webapp.executeAs);
});
