# บอท Vansale

ตัวที่ดึงบิลกับวงเงินออกจาก Vansale เข้าระบบ และคีย์ใบรับชำระกลับเข้า Vansale

**รันบน VPS ของตัวเอง ไม่ได้รันบน Vercel** เพราะ Vercel รัน Playwright ไม่ไหว
(ขนาด bundle และเวลาที่ฟังก์ชันรันได้ไม่พอ)

---

## บอทคุยกับระบบยังไง

บอท **โทรออกอย่างเดียว** ไม่เคยถูกเรียกเข้า

```
VPS ──► POST /api/worker/claim   ขอว่ามีงานไหม
VPS ──► POST /api/worker/result  รายงานผล
VPS ──► POST /api/vansale/invoices , /api/vansale/credit   ส่งไฟล์ที่ export มา
```

แปลว่า VPS ไม่ต้องเปิดพอร์ตเข้า และเครือข่าย KCP ไม่ต้องเจาะรู
ถ้าเครื่องโดนแฮก สิ่งที่คนร้ายได้คือสิทธิ์ยิง API ชุดนี้เท่านั้น

**โหมดกับสวิตช์ปิดอยู่ในฐานข้อมูล ไม่ได้อยู่ในเครื่องนี้** บอทถามใหม่ทุกครั้งที่ขอ
งาน กดหยุดจากหน้า `/worker` แล้วบอทจะหยุดภายในรอบถัดไป โดยไม่ต้องเข้า VPS
และไม่ต้อง deploy อะไรเลย

---

## สองโหมด

| โหมด | บอททำอะไร |
|---|---|
| `SHADOW` | เปิดฟอร์ม กรอกครบ **แล้วหยุด ไม่กดบันทึก** รายงานกลับว่าจะคีย์ยอดเท่าไหร่ |
| `LIVE` | กดบันทึกจริง แล้ว**อ่านใบรับชำระกลับออกมายืนยัน**ก่อนกลบวงเงินชั่วคราว |

เริ่มที่ `SHADOW` เสมอ หน้า `/worker` จะเทียบให้ว่าบอทจะคีย์เท่าไหร่กับที่บัญชี
คีย์จริงเท่าไหร่ ถ้าตรงกันติดกันสักสองสัปดาห์ค่อยเปลี่ยนเป็น `LIVE`

---

## กฎความปลอดภัยที่ฝังไว้ในระบบ ไม่ใช่แค่เขียนไว้ในเอกสาร

**ไม่มีการลองใหม่เอง สำหรับงานคีย์ใบรับชำระ** ถ้าบอทกดบันทึกแล้วตาย หรือกดแล้ว
ยืนยันย้อนกลับไม่ได้ งานจะไปอยู่สถานะ `NEEDS_CHECK` ให้คนเข้าไปดูใน Vansale
เพราะจากฝั่งนี้ไม่มีทางรู้ว่าใบรับชำระถูกบันทึกไปแล้วหรือยัง การลองใหม่คือวิธีที่
เงินก้อนเดียวกลายเป็นใบรับชำระสองใบ

**"กดบันทึกแล้ว" ไม่นับว่าสำเร็จ** ต้องอ่านกลับจาก Vansale ว่ามีใบนั้นจริงและยอดตรง
ถึงจะกลบวงเงินชั่วคราว ถ้าอ่านกลับไม่ได้ วงเงินชั่วคราวจะ **ไม่ถูกกลบ** —
ฝั่งที่ปลอดภัยกว่าคือลูกค้ายังมีวงเงินใช้ ดีกว่าโดนตัดวงเงินทั้งที่ Vansale
ไม่มีบันทึกการจ่ายนั้น

**ใบตัดบิลหนึ่งใบมีงานค้างได้แค่งานเดียว** บังคับด้วย unique index ในฐานข้อมูล
ไม่ได้พึ่งโค้ดฝั่งแอป

**งานถูกจ่ายด้วย `for update skip locked`** บอทสองตัวจึงไม่มีทางได้งานใบเดียวกัน

---

## ติดตั้งบน VPS

ใช้ Ubuntu 22.04 ขึ้นไป เครื่องเล็กสุดก็พอ (1 vCPU / 2 GB)

```bash
# 1. Node 20 และ Playwright
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
cd /opt && sudo git clone https://github.com/hihydraa/kc-fleet.git
cd /opt/kc-fleet/worker && sudo npm install
sudo npx playwright install --with-deps chromium

# 2. ค่าตั้งต้น — ไฟล์นี้ห้ามขึ้น git
sudo install -m 600 /dev/null /etc/kc-fleet-worker.env
sudo nano /etc/kc-fleet-worker.env
```

```ini
FLEET_BASE_URL=https://kc-fleet.vercel.app
FLEET_API_KEY=<ค่าเดียวกับที่ตั้งใน Vercel>
WORKER_NAME=vps-1

VANSALE_URL=https://kcpetroleum.posvansale.com
VANSALE_USER=<user ของบอทโดยเฉพาะ ไม่ใช่ของคน>
VANSALE_PASS=<รหัสของ user ตัวนั้น>

PULL_MINUTES=60
POLL_SECONDS=30
```

**ให้บอทมี user ของตัวเองใน Vansale** ไม่ใช้ร่วมกับคน เวลามีอะไรผิดปกติใน Vansale
จะได้แยกออกทันทีว่าคนทำหรือบอททำ และจำกัดสิทธิ์ให้เหลือเท่าที่ต้องใช้ได้

```bash
# 3. ให้รันค้างและฟื้นเองเมื่อเครื่อง reboot
sudo tee /etc/systemd/system/kc-fleet-worker.service >/dev/null <<'UNIT'
[Unit]
Description=KC Fleet Vansale worker
After=network-online.target

[Service]
Type=simple
WorkingDirectory=/opt/kc-fleet/worker
EnvironmentFile=/etc/kc-fleet-worker.env
ExecStart=/usr/bin/node src/run.js
Restart=always
RestartSec=20
User=nobody

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now kc-fleet-worker
journalctl -u kc-fleet-worker -f
```

หน้า `/worker` มีช่อง "บอทติดต่อมาล่าสุด" ถ้าเงินเกิน 90 นาทีจะขึ้นเตือนว่าผิดปกติ

---

## สถานะยังไม่พร้อมใช้งานจริง

`src/adapters/vansale.js` **ยังไม่สมบูรณ์โดยตั้งใจ** selector ทุกตัวเป็น
placeholder ที่ **throw ทิ้ง ไม่ใช่เดา** เพราะ selector ที่เผลอจับผิดช่องคือวิธีที่
ใบรับชำระไปโผล่ผิดลูกค้า

ต้องเปิดหน้าจอ Vansale จริงดูก่อน แล้วเติม 6 จุดนี้

1. ช่องชื่อผู้ใช้ รหัสผ่าน ปุ่มเข้าสู่ระบบ
2. เมนู ตรวจสอบ → สถานะ ขายเชื่อ และปุ่มส่งออก
3. หน้ากำหนดวงเงินเครดิต และปุ่มส่งออกเครดิตคงเหลือ
4. ฟอร์มคีย์ใบรับชำระ: เลือกลูกค้า เลือกบิล กรอกยอด
5. ปุ่มบันทึก และที่อ่านเลขที่ใบรับชำระหลังบันทึก
6. รายงานรับชำระหนี้ สำหรับอ่านย้อนกลับมายืนยัน

ส่วนอื่นทั้งหมด — คิว การล็อก shadow mode การยืนยันย้อนกลับ สวิตช์ปิด —
เสร็จและผ่านเทสต์แล้ว

## เทสต์

```bash
cd worker && FLEET_BASE_URL=... FLEET_API_KEY=... WORKER_ADAPTER=mock npm test
```

รันทั้งลูปกับฐานข้อมูลจริง โดยใช้ตัวแทน Vansale ปลอม 16 ข้อ ครอบคลุมกรณีที่
อันตรายที่สุด คือบันทึกแล้วยืนยันไม่ได้ ต้องไม่ตัดวงเงินลูกค้า
