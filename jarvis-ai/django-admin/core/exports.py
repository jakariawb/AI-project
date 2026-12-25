import io
from django.http import HttpResponse
from django.utils import timezone
from openpyxl import Workbook
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas


def export_queryset_to_xlsx(title: str, headers: list[str], rows: list[list[str]], filename: str) -> HttpResponse:
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    ws.append(headers)
    for row in rows:
        ws.append([str(cell) for cell in row])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    response = HttpResponse(
        buf.getvalue(),
        content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response


def export_queryset_to_pdf(title: str, headers: list[str], rows: list[list[str]], filename: str) -> HttpResponse:
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=letter)
    width, height = letter

    y = height - 45
    pdf.setFont('Helvetica-Bold', 14)
    pdf.drawString(40, y, title)
    y -= 18
    pdf.setFont('Helvetica', 9)
    pdf.drawString(40, y, f'Generated: {timezone.now().strftime("%Y-%m-%d %H:%M UTC")} | Rows: {len(rows)}')
    y -= 24

    pdf.setFont('Helvetica-Bold', 9)
    pdf.drawString(40, y, ' | '.join(headers)[:110])
    y -= 14
    pdf.line(40, y + 8, width - 40, y + 8)
    pdf.setFont('Helvetica', 8)

    for row in rows:
        if y < 50:
            pdf.showPage()
            y = height - 45
            pdf.setFont('Helvetica', 8)
        line = ' | '.join(str(v).replace('\n', ' ') for v in row)[:115]
        pdf.drawString(40, y, line)
        y -= 13

    pdf.save()
    buf.seek(0)
    response = HttpResponse(buf.getvalue(), content_type='application/pdf')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response
