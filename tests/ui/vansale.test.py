"""
หน้าสร้างไฟล์นำเข้ารับชำระเข้า Vansale

กติกาข้อ 7 ของ Vansale คือ "จำนวนเงินต้องตรงกับยอดค้างพอดี" ซึ่งแปลว่าบิลที่
จ่ายบางส่วนใส่ในไฟล์ไม่ได้ และ Vansale ปฏิเสธไฟล์ทั้งไฟล์เมื่อมีแถวเดียวผิด
ข้อสอบจริงของหน้านี้จึงไม่ใช่ "สร้างไฟล์ได้" แต่คือ "ไม่เอาแถวที่จะทำให้
ทั้งไฟล์ตกลงไป"

  BASE=http://127.0.0.1:3240 PASS=... python3 tests/ui/vansale.test.py
"""
import os, subprocess, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3240")
USER = os.environ.get("USER_NAME", "boss")
PASS = os.environ["PASS"]
DB = os.environ.get("DB", "bot")

passed = failed = 0
def ok(name, cond):
    global passed, failed
    if cond: passed += 1; print("  ok   " + name)
    else: failed += 1; print("  FAIL " + name)

def psql(sql):
    return subprocess.run(["su", "-l", "pgtest", "-c",
        f'psql -h /tmp/pgrun -U postgres -d {DB} -At -c "{sql}"'],
        capture_output=True, text=True).stdout.strip()

here = os.path.dirname(os.path.abspath(__file__))
subprocess.run(["su", "-l", "pgtest", "-c",
    f"psql -h /tmp/pgrun -U postgres -d {DB} -q -v ON_ERROR_STOP=1 -f {here}/vansale.seed.sql"],
    check=True, capture_output=True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 1100})
    page.goto(BASE + "/login", wait_until="domcontentloaded")
    page.fill("input[name=username]", USER); page.fill("input[name=password]", PASS)
    page.click("button[type=submit]"); page.wait_for_timeout(3000)
    if page.url.endswith("/login"):
        print("  FAIL เข้าสู่ระบบไม่ได้"); sys.exit(1)

    page.goto(BASE + "/vansale", wait_until="domcontentloaded")
    page.wait_for_timeout(2000)
    body = page.inner_text("body")

    print("— แยกใบที่นำเข้าได้ออกจากใบที่นำเข้าไม่ได้ —")
    ok("จัดกลุ่ม SI และ SJ แยกกัน", "ขายเชื่อ (SI → RI)" in body and "SJ → RJ" in body)
    ok("SI ที่พร้อมมี 2 บิล", "ขายเชื่อ (SI → RI) · 2 บิล" in body)
    ok("SJ ที่พร้อมมี 1 บิล", "SJ → RJ) · 1 บิล" in body)
    ok("ใบที่จ่ายบางส่วนไม่อยู่ในกลุ่มพร้อมนำเข้า", "ต้องคีย์เองที่ Vansale · 1 บิล" in body)
    ok("  และบอกเหตุผลว่าทำไม", "Vansale รับเฉพาะยอดเต็ม" in body)
    ok("เตือนว่าวันที่เอกสารคือวันที่อัปโหลด", "วันที่อัปโหลด" in body)

    print("— ไฟล์ CSV —")
    # ดึงผ่าน fetch ในหน้าเว็บเอง เพราะคุกกี้ของ session ติดไปด้วยเหมือนตอนคนกดดาวน์โหลดจริง
    def grab(url):
        return page.evaluate("""async (u) => {
            const r = await fetch(u, { credentials: 'same-origin' });
            const b = new Uint8Array(await r.arrayBuffer());
            return { type: r.headers.get('content-type') || '',
                     bom: [b[0], b[1], b[2]],
                     text: new TextDecoder('utf-8').decode(b).replace(/^\uFEFF/, '') };
        }""", url)

    f = grab("/vansale/csv?type=SI")
    text = f["text"]
    lines = text.strip().split("\r\n")
    ok("เป็นไฟล์ csv", "text/csv" in f["type"])
    ok("มี BOM เพื่อให้ Excel อ่านภาษาไทยออก", f["bom"] == [239, 187, 191])
    ok("หัวตารางตรงกับที่ Vansale กำหนด", lines[0] == "เลขที่เอกสาร,จำนวนเงิน")
    ok("มีเฉพาะบิลที่จ่ายเต็ม 2 บรรทัด", len(lines) == 3)
    ok("  ใบที่จ่ายบางส่วนไม่หลุดเข้าไฟล์", "SIA1261200103" not in text)
    ok("  ใบ SJ ไม่ปนมาในไฟล์ SI", "SJA1261200104" not in text)
    ok("ตัวเลขไม่มีจุลภาค และมีทศนิยมสองตำแหน่ง", lines[1].split(",")[1] == "20000.00")

    ok("ไฟล์ SJ มีเฉพาะบิล SJ", grab("/vansale/csv?type=SJ")["text"].count("SJA1261200104") == 1)
    one = grab("/vansale/csv?type=SI&one=1")["text"]
    ok("ไฟล์ทดสอบมีบรรทัดเดียว", len(one.strip().split("\r\n")) == 2)

    print("— บันทึกว่านำเข้าแล้ว —")
    si_card = page.locator('.card:has-text("SI → RI")')
    si_card.locator('input[name=count]').fill("1")
    si_card.locator('button[type=submit]').click()
    page.wait_for_timeout(2500)
    ok("แจ้งจำนวนไม่ตรง → ปฏิเสธ", "จำนวนไม่ตรงกัน" in page.inner_text("body"))
    ok("  และยังไม่บันทึกอะไร",
       psql("select count(*) from allocation_lines where vansale_keyed_at is not null") == "0")

    page.reload(wait_until="domcontentloaded"); page.wait_for_timeout(1500)
    si_card = page.locator('.card:has-text("SI → RI")')
    si_card.locator('input[name=count]').fill("2")
    si_card.locator('button[type=submit]').click()
    page.wait_for_timeout(3000)
    after = page.inner_text("body")
    # ข้อความยืนยันต้องอยู่รอดแม้การ์ดที่กดปุ่มจะหายไปแล้ว
    ok("แจ้งจำนวนตรง → ยืนยันผลให้เห็นชัด", "สำเร็จแล้ว 2 รายการ" in after)
    ok("  และบอกว่าห้ามอัปโหลดซ้ำ", "ไม่ต้องอัปโหลดไฟล์เดิมซ้ำ" in after)
    ok("  ขึ้นในประวัติพร้อมเลขชุด", "นำเข้าไปแล้ว" in after and "VS" in after)
    ok("  SI หายไปจากรายการรอ", "ขายเชื่อ (SI → RI)" not in after)
    ok("  แต่ SJ ยังรออยู่ ไม่ถูกเหมาไปด้วย", "SJ → RJ) · 1 บิล" in after)
    ok("  ใบที่ต้องคีย์เองยังอยู่", "ต้องคีย์เองที่ Vansale" in after)
    ok("ฐานข้อมูลบันทึกครบ 2 บรรทัด",
       psql("select count(*) from allocation_lines where vansale_keyed_at is not null") == "2")
    ok("  และบันทึกว่าใครทำ",
       psql("select distinct vansale_keyed_by from allocation_lines where vansale_keyed_at is not null") == USER)

    page.screenshot(path="/tmp/vansale.png", full_page=True)
    browser.close()

print(f"\nนำเข้ารับชำระ Vansale: {passed} ผ่าน, {failed} ไม่ผ่าน")
sys.exit(1 if failed else 0)
