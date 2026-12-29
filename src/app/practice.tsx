'use client';

import { useState } from 'react';
import { allocateFifo } from '@/lib/allocate';
import { money } from '@/lib/credit';
import PumpCard from './forecourt/pump-card';

const points = ['A1','A2','B1','B2'];
const bills = [900, 12000].map((outstanding, i) => ({
  document_no: 'SIM-0' + (i+1), outstanding, doc_date: '2026-0' + (i+1) + '-01', overdue_days: 0
}));
const stages = ['ตรวจสลิป','รอบัญชียืนยัน','ยืนยันแล้ว','บันทึกเลขใบรับชำระแล้ว','ปฏิเสธแล้ว'];

export default function Practice({forecourt}: {forecourt: boolean}) {
  const [step,setStep] = useState(0);
  const [amount,setAmount] = useState(7754);
  const [receipt,setReceipt] = useState('SIM-R001');
  const [msg,setMsg] = useState('');
  const [pump,setPump] = useState(0);
  const [fill,setFill] = useState(0);
  const [at,setAt] = useState('');
  const [litres,setLitres] = useState(100);
  const plan = allocateFifo(amount,bills);
  const credit = step === 1 || step === 2 ? amount : 0;
  const payment = !forecourt || fill === 3;
  return <>
    <div className="warnbox"><b>โหมดฝึก • สาขาสีดา</b>　ใช้ข้อมูลสมมติในหน้านี้เท่านั้น ไม่มีการส่งสลิปหรือเขียนยอดจริง
      <p><a href={forecourt ? '/forecourt?practice=1' : '/slips?practice=1'}>เริ่มใหม่</a>　·　<a href={forecourt ? '/forecourt' : '/slips'}>ออกจากโหมดฝึก</a></p>
    </div>
    {forecourt && <>
      <h1>จอหน้าลาน</h1>
      <div className="pumps">{points.map((code,i)=><PumpCard key={code} editable={false}
        point={{code,label:'ตู้ '+(i<2?1:2)+(i%2?' ขวา':' ซ้าย'),island:code[0]}}
        session={pump===i && (fill===1 || fill===2) ? {
          id:'SIM', pump_code:code, plate:'71-1101 กส', company_name:'สีดาขนส่ง (จำลอง)',
          vansale_customer_code:'SIM', tag_code:'SIM-71', status:fill===1?'READING':'FILLING',
          credit_status_at_read:'GREEN', available_at_read:'73400', credit_limit:'100000', captured_at_read:at,
          override:false, override_reason:null, staff:null, started_at:at
        }:null}/>)}</div>
      <div className="card">
        {fill===0 && <><label>หัวจ่าย <select value={pump} onChange={e=>setPump(+e.target.value)}>{points.map((p,i)=><option key={p} value={i}>{p}</option>)}</select></label>　<button onClick={()=>{setAt(new Date().toISOString());setFill(1)}}>แตะแท็ก 71-1101 กส</button></>}
        {fill===1 && <button onClick={()=>setFill(2)}>เริ่มเติม</button>}
        {fill===2 && <form onSubmit={e=>{e.preventDefault();setFill(3);setAmount(Math.round(litres*3200)/100)}}>
          <label>ลิตร <input type="number" min="0.01" max="1000" step="0.01" required value={litres||''} onChange={e=>setLitres(+e.target.value)}/></label> × 32 บาท　<button>บันทึกการเติมจำลอง</button></form>}
        {fill===3 && <b>{points[pump]} · เติมแล้ว {litres} ลิตร รวม {money(litres*32)} บาท</b>}
      </div>
    </>}
    {payment && <>
      <h1>รับชำระ · สีดาขนส่ง (จำลอง)</h1>
      <div className="card">
        <h2>{stages[step]}</h2>
        <p>สลิป SIM-71 · บัญชีตัวอย่างลงท้าย 1234 · {money(amount)} บาท</p>
        <p>วงเงินชั่วคราว +{money(credit)} บาท</p>
        {step===0 ? <><p>บิลค้างเดิม 900 และ 12,000 บาท ระบบจะตัดบิลเก่าสุดก่อน</p>
          <button onClick={()=>setStep(1)}>ใช้สลิปตัวอย่างที่ผ่านการตรวจ</button></> :
          <>
            <p>ยอดที่เสนอให้ตัด {money(plan.allocated)} บาท · เงินคงเหลือรอจัดสรร {money(plan.remainder)} บาท</p>
            {bills.map(b=><p key={b.document_no}>{b.document_no} · {money(b.outstanding)} บาท · {plan.lines.some(l=>l.document_no===b.document_no)?'อยู่ในข้อเสนอ':'ยังไม่ตัด'}</p>)}
            {step===1 && <><button onClick={()=>setStep(2)}>ยืนยันการตัดบิล</button>　<button className="ghost" onClick={()=>setStep(4)}>ปฏิเสธ</button></>}
            {step===2 && <form onSubmit={e=>{e.preventDefault();if(receipt.trim())setStep(3)}}>
              <label>เลขใบรับชำระจำลอง <input required value={receipt} onChange={e=>setReceipt(e.target.value)}/></label>　<button>จำลองการคีย์เข้า Vansale</button></form>}
            {step===3 && <p>ใบรับชำระ {receipt} · ปิดวงเงินชั่วคราวแล้ว</p>}
            {step===4 && <p>คืนวงเงินชั่วคราวเป็นศูนย์แล้ว</p>}
            <p><button className="ghost" onClick={()=>setMsg('สลิป SIM-71 ถูกใช้แล้ว ไม่มีการเพิ่มวงเงินซ้ำ')}>ทดลองส่งสลิปซ้ำ</button></p>
            <p role="status">{msg}</p>
          </>}
      </div>
    </>}
  </>;
}
