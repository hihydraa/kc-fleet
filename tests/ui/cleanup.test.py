"""
ปุ่มลบบิลที่นำเข้ามาทดสอบ — ทดสอบผ่านหน้าเว็บจริง

สิ่งที่ต้องพิสูจน์ไม่ใช่ว่า "ลบได้" แต่คือ "ลบเฉพาะที่ลบได้" บิลที่มีการ
ตัดชำระผูกอยู่ต้องรอด เพราะถ้าหายไป จะเหลือรายการตัดชำระที่ชี้ไปยังบิลที่
ไม่มีอยู่ ซึ่งเป็นรูโหว่ในหลักฐานการรับเงินของใครบางคน

  BASE=http://127.0.0.1:3240 USER=boss PASS=... python3 tests/ui/cleanup.test.py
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
    if cond:
        passed += 1; print("  ok   " + name)
    else:
        failed += 1; print("  FAIL " + name)

def sql(text):
    out = subprocess.run(
        ["su", "-l", "pgtest", "-c",
         f'psql -h /tmp/pgrun -U postgres -d {DB} -At -c "{text}"'],
        capture_output=True, text=True)
    return out.stdout.strip()

here = os.path.dirname(os.path.abspath(__file__))
subprocess.run(["su", "-l", "pgtest", "-c",
                f"psql -h /tmp/pgrun -U postgres -d {DB} -q -v ON_ERROR_STOP=1 "
                f"-f {here}/cleanup.seed.sql"], check=True, capture_output=True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 1100})
    page.goto(BASE + "/login", wait_until="domcontentloaded")
    page.fill("input[name=username]", USER)
    page.fill("input[name=password]", PASS)
    page.click("button[type=submit]")
    page.wait_for_timeout(3500)
    if page.url.endswith("/login"):
        print("  FAIL เข้าสู่ระบบไม่ได้ — ตรวจ USER_NAME / PASS"); sys.exit(1)

    page.goto(BASE + "/invoices", wait_until="domcontentloaded")
    page.wait_for_timeout(2000)
    CARD = '.card:has-text("ลบบิลที่นำเข้ามาทดสอบ")'
    ok("การ์ดแสดงให้ผู้ดูแลสูงสุด", "ลบบิลที่นำเข้ามาทดสอบ" in page.inner_text("body"))

    text = page.locator(CARD).inner_text()
    ok("ตารางบอกทุกสาขาที่มีบิล", "A1" in text and "A3" in text)
    ok("ปุ่มลบปิดไว้จนกว่าจะเลือกสาขา", page.locator(CARD + " button.danger").is_disabled())

    page.locator(CARD + " select[name=branch]").select_option("A1")
    page.wait_for_timeout(600)
    preview = page.locator(CARD).inner_text()
    ok("บอกล่วงหน้าว่าจะลบกี่ใบ เก็บกี่ใบ", "ตัดชำระผูกอยู่" in preview)
    ok("  เตือนว่าย้อนกลับไม่ได้", "ย้อนกลับไม่ได้" in preview)

    # พิมพ์ยืนยันไม่ตรง ต้องไม่ลบอะไรเลย
    before = sql("select count(*) from vansale_invoices where document_no like 'UITEST-A1%'")
    page.locator(CARD + " input[name=confirm]").fill("A3")
    page.locator(CARD + " button.danger").click()
    page.wait_for_timeout(3000)
    ok("พิมพ์ยืนยันไม่ตรง → ปฏิเสธ", "ให้ตรงเพื่อยืนยัน" in page.inner_text("body"))
    ok("  และไม่ลบอะไรเลย",
       sql("select count(*) from vansale_invoices where document_no like 'UITEST-A1%'") == before)

    page.reload(wait_until="domcontentloaded")
    page.wait_for_timeout(1500)
    page.locator(CARD + " select[name=branch]").select_option("A1")
    page.wait_for_timeout(400)
    page.locator(CARD + " input[name=confirm]").fill("A1")
    page.locator(CARD + " button.danger").click()
    page.wait_for_timeout(4000)

    after = page.inner_text("body")
    ok("ลบแล้ว และบอกจำนวนที่ลบจริง", "ลบบิลของสาขา A1 ไป 2 ใบ" in after)
    ok("  บอกว่าเก็บใบที่ตัดชำระแล้วไว้", "เก็บไว้ 1 ใบ" in after)
    browser.close()

ok("บิลที่ยังไม่ถูกแตะ ถูกลบ",
   sql("select count(*) from vansale_invoices where document_no in ('UITEST-A1-2','UITEST-A1-3')") == "0")
ok("บิลที่ตัดชำระแล้ว รอด",
   sql("select count(*) from vansale_invoices where document_no='UITEST-A1-1'") == "1")
ok("ไม่มีรายการตัดชำระที่ชี้ไปบิลที่หายไป",
   sql("select count(*) from allocation_lines l where l.document_no like 'UITEST%' "
       "and not exists (select 1 from vansale_invoices i where i.document_no=l.document_no)") == "0")
ok("สาขาอื่นไม่ถูกแตะต้อง",
   sql("select count(*) from vansale_invoices where document_no='UITEST-A3-1'") == "1")
ok("บันทึกไว้ว่าใครลบ ลบอะไรไป",
   sql("select after::text from audit_log where action='invoices.remove_branch' "
       "order by id desc limit 1") == '{"kept": 1, "deleted": 2}')

print(f"\nปุ่มลบบิลทดสอบ: {passed} ผ่าน, {failed} ไม่ผ่าน")
sys.exit(1 if failed else 0)
