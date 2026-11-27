import {totalLeaveDays} from './leaves.js';

const knownStatuses=['Approved','Pending','Rejected'];
const normalizeStatus=value=>{
 const status=String(value??'').trim();
 return knownStatuses.find(known=>known.toLowerCase()===status.toLowerCase())||status;
};
const normalizeType=value=>value==='Earned'?'Earned/Annual':String(value??'');

export function leaveReportRows(records,policy){
 return records.map(record=>{
  const created=record.created?new Date(record.created):null;
  const total=Number(record.totalDays);
  return {
   ...record,
   employeeId:String(record.employeeId??''),
   employeeName:String(record.employeeName||'Unknown employee'),
   type:normalizeType(record.type),
   status:normalizeStatus(record.status),
   workingDays:record.totalDays!==''&&record.totalDays!==null&&record.totalDays!==undefined&&Number.isFinite(total)&&total>0?total:totalLeaveDays(record,policy),
   appliedDate:created&&Number.isFinite(created.getTime())?created.toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):'—'
  };
 });
}

export function filterLeaveReport(records,{employeeId='',status='',type='',fromDate='',toDate=''}={}){
 if(fromDate&&toDate&&fromDate>toDate)return [];
 const wantedStatus=normalizeStatus(status);
 return records.filter(record=>
  (!employeeId||String(record.employeeId)===String(employeeId))&&
  (!status||normalizeStatus(record.status)===wantedStatus)&&
  (!type||normalizeType(record.type)===type)&&
  (!(fromDate||toDate)||/^\d{4}-\d{2}-\d{2}$/.test(record.start||'')&&/^\d{4}-\d{2}-\d{2}$/.test(record.end||'')&&(!toDate||record.start<=toDate)&&(!fromDate||record.end>=fromDate))
 );
}

export function leaveReportMetrics(records,policy){
 return {
  totalRequests:records.length,
  approvedDays:records.filter(record=>normalizeStatus(record.status)==='Approved').reduce((total,record)=>total+(Number.isFinite(Number(record.workingDays))?Number(record.workingDays):totalLeaveDays(record,policy)),0),
  pendingRequests:records.filter(record=>normalizeStatus(record.status)==='Pending').length,
  rejectedRequests:records.filter(record=>normalizeStatus(record.status)==='Rejected').length,
  leaveBalance:'Not Configured'
 };
}

export function leaveReportCsv(records,policy){
 const escape=value=>{
  let text=String(value??'');
  if(typeof value==='string'&&/^[\s\u0000-\u001f]*[=+\-@]/.test(value))text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
 };
 const columns=['Employee name','Employee ID','Leave type','From date','To date','Working leave days','Leave status','Applied date'];
 const rows=leaveReportRows(records,policy).map(record=>[record.employeeName,record.employeeId,record.type,record.start,record.end,record.workingDays,record.status,record.appliedDate]);
 return [columns,...rows].map(row=>row.map(escape).join(',')).join('\r\n');
}
