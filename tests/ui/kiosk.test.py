"""
จอหน้าลาน โหมดเต็มจอ — ทดสอบผ่านหน้าเว็บจริงที่ขนาดแท็บเล็ต

ข้อที่สำคัญที่สุดคือข้อ "รถมาใหม่โผล่เองโดยไม่ต้องรีเฟรช" จอหน้าลานที่ต้องรอ
ให้คนกดรีเฟรชก่อนถึงจะเห็นรถ ไม่ใช่จอหน้าลาน และความพังแบบนี้มองไม่ออกจาก
ภาพนิ่ง เพราะหน้าจอที่ค้างอยู่หน้าตาเหมือนหน้าจอที่ทำงานปกติทุกประการ

  BASE=http://127.0.0.1:3240 PASS=... python3 tests/ui/kiosk.test.py
"""
import os, subprocess, sys, time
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

def psql(args):
    return subprocess.run(["su", "-l", "pgtest", "-c",
        f'psql -h /tmp/pgrun -U postgres -d {DB} -At {args}'],
        capture_output=True, text=True).stdout.strip()

here = os.path.dirname(os.path.abspath(__file__))
subprocess.run(["su", "-l", "pgtest", "-c",
    f"psql -h /tmp/pgrun -U postgres -d {DB} -q -v ON_ERROR_STOP=1 -f {here}/kiosk.seed.sql"],
    check=True, capture_output=True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1024, "height": 768})
    page.goto(BASE + "/login", wait_until="domcontentloaded")
    page.fill("input[name=username]", USER); page.fill("input[name=password]", PASS)
    page.click("button[type=submit]"); page.wait_for_timeout(3000)
    if page.url.endswith("/login"):
        print("  FAIL เข้าสู่ระบบไม่ได้"); sys.exit(1)

    page.goto(BASE + "/forecourt?kiosk=1", wait_until="domcontentloaded")
    page.wait_for_timeout(2500)

    print("— หน้าตาและการจัดวาง —")
    ok("ไม่มีเมนูข้าง", page.locator(".shell").count() == 0)
    ok("จัดกลุ่มตามเกาะจริง", page.locator(".kiosk-island h2").all_inner_texts() == ["เกาะ A", "เกาะ B"])
    ok("หัวจ่ายว่างบอกว่าว่าง", "ว่าง" in page.locator(".kpump.idle").first.inner_text())
    ok("ไม่ล้นจอแท็บเล็ต", page.evaluate("document.documentElement.scrollWidth") <= 1024)

    print("— แถบวงเงิน —")
    a1 = page.locator(".kpump.GREEN").first
    frac = a1.locator(".kbar-fill").evaluate(
        "e => e.getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width")
    ok("แถบยาวเท่าสัดส่วนที่ 'เหลือ' ไม่ใช่ที่ใช้ไป", 0.44 <= frac <= 0.52)
    ok("  ตัวเลขใต้แถบตรงกัน", "48,200" in a1.inner_text())
    red = page.locator(".kpump.RED").first
    ok("เกินวงเงิน แถบทึบทั้งเส้น ไม่ใช่แถบสั้น", red.locator(".kbar.over").count() == 1)
    ok("  และบอกว่าเกินเท่าไหร่", "เกินวงเงิน" in red.inner_text() and "3,250" in red.inner_text())

    print("— เวลารอ เดินจริง —")
    first = a1.locator(".kpump-top em").inner_text()
    page.wait_for_timeout(2200)
    ok("ตัวเลขเวลาขยับเอง", a1.locator(".kpump-top em").inner_text() != first)

    print("— รถมาใหม่ ต้องโผล่เองโดยไม่ต้องรีเฟรช —")
    ok("ก่อนหน้านี้ B2 ยังว่าง", "75-1504" not in page.inner_text("body"))
    psql('-c "insert into pump_sessions (pump_point_id, vehicle_id, company_id, tag_code, '
         'plate, status, credit_status_at_read, available_at_read, captured_at_read, started_at) '
         "select p.id, v.id, v.company_id, t.epc, v.plate, 'READING', 'GREEN', 61000.00, "
         "now(), now() from pump_points p, vehicles v join vehicle_tags t on t.vehicle_id = v.id "
         "where p.code='B2' and v.plate='75-1504 กส' limit 1\"")
    appeared = False
    for _ in range(14):
        page.wait_for_timeout(1000)
        if "75-1504" in page.inner_text("body"):
            appeared = True; break
    ok("รถใหม่โผล่เองภายในไม่กี่วินาที", appeared)

    print("— แป้นตัวเลข —")
    fill_card = page.locator(".kpump.AMBER").first
    fill_card.locator(".kfield").first.click()
    page.wait_for_timeout(400)
    ok("แตะช่องลิตรแล้วแป้นเด้งขึ้น", fill_card.locator(".kpad").count() == 1)
    for key in ["3", "5", "0", ".", "5"]:
        fill_card.locator(f".kpad-keys button:text-is('{key}')").click()
    ok("  กดเลขแล้วขึ้นตามที่กด", fill_card.locator(".kpad-out").inner_text() == "350.5")
    fill_card.locator(".kpad-keys button[aria-label='ลบตัวสุดท้าย']").click()
    ok("  ปุ่มลบทำงาน", fill_card.locator(".kpad-out").inner_text() == "350.")
    fill_card.locator(".kpad-keys button:text-is('0')").click()
    fill_card.locator(".kpad-done").click(); page.wait_for_timeout(400)
    ok("  ปิดแป้นแล้วค่าติดอยู่ที่ช่อง", "350.0" in fill_card.locator(".kfield").first.inner_text())

    fill_card.locator(".kfield").nth(1).click(); page.wait_for_timeout(400)
    for key in ["1", "2", "0", "0", "0"]:
        fill_card.locator(f".kpad-keys button:text-is('{key}')").click()
    fill_card.locator(".kpad-done").click(); page.wait_for_timeout(400)
    fill_card.locator("button[type=submit]").click()
    page.wait_for_timeout(4000)
    ok("บันทึกการเติมแล้ว ยอดลงฐานข้อมูลจริง",
       psql("-c \"select litres||'|'||amount from pump_sessions where status='DONE' "
            "order by finished_at desc limit 1\"") == "350.00|12000.00")

    page.screenshot(path="/tmp/k-land.png")
    browser.close()

print(f"\nจอหน้าลานเต็มจอ: {passed} ผ่าน, {failed} ไม่ผ่าน")
sys.exit(1 if failed else 0)
