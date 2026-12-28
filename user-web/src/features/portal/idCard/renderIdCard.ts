import QRCode from 'qrcode'
import { templateUrl, verifyUrl } from '@/features/portal/idCard/idCardModel'

const CARD_W = 602
const CARD_H = 1024
const EXPORT_SCALE = 2

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load image'))
    img.src = src
  })
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + r)
  ctx.lineTo(x + width, y + height - r)
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  ctx.lineTo(x + r, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, startSize: number, minSize: number) {
  let size = startSize
  ctx.font = `700 ${size}px Poppins, sans-serif`
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 1
    ctx.font = `700 ${size}px Poppins, sans-serif`
  }
  return size
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const scale = Math.max(w / img.width, h / img.height)
  const dw = img.width * scale
  const dh = img.height * scale
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
}

export async function makeQrDataUrl(verifyToken: string) {
  return QRCode.toDataURL(verifyUrl(verifyToken), {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 280,
    color: { dark: '#1f2937', light: '#ffffff' },
  })
}

export async function renderIdCardPng(input: {
  name: string
  cardCode: string
  roleTitle: string
  roleType: string
  phone: string
  email: string
  photoUrl?: string | null
  verifyToken: string
}): Promise<string> {
  await document.fonts.ready
  const canvas = document.createElement('canvas')
  canvas.width = CARD_W * EXPORT_SCALE
  canvas.height = CARD_H * EXPORT_SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not prepare the ID card image.')
  ctx.scale(EXPORT_SCALE, EXPORT_SCALE)

  const bg = await loadImage(templateUrl())
  ctx.drawImage(bg, 0, 0, CARD_W, CARD_H)

  if (input.photoUrl) {
    try {
      const photo = await loadImage(input.photoUrl)
      ctx.save()
      roundRect(ctx, 176, 157, 250, 250, 28)
      ctx.clip()
      drawCover(ctx, photo, 176, 157, 250, 250)
      ctx.restore()
    } catch {
      /* keep the empty photo well from the template */
    }
  }

  ctx.fillStyle = '#ffffff'
  ctx.font = '700 14px Poppins, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`ID: ${input.cardCode}`, 477, 52)

  const name = input.name || 'Your Name'
  const nameSize = fitText(ctx, name, 500, 32, 18)
  ctx.fillStyle = '#1f2937'
  ctx.font = `700 ${nameSize}px Poppins, sans-serif`
  ctx.fillText(name, CARD_W / 2, 450)

  ctx.fillStyle = '#6c2eff'
  ctx.font = '700 22px Poppins, sans-serif'
  ctx.fillText(input.roleTitle, CARD_W / 2, 508)

  ctx.fillStyle = '#1f2937'
  ctx.font = '600 18px Poppins, sans-serif'
  ctx.fillText(input.roleType, CARD_W / 2, 566)

  ctx.textAlign = 'left'
  ctx.font = '500 15px Poppins, sans-serif'
  if (input.phone) ctx.fillText(input.phone, 268, 639)
  if (input.email) {
    const emailSize = fitText(ctx, input.email, 330, 15, 11)
    ctx.font = `500 ${emailSize}px Poppins, sans-serif`
    ctx.fillText(input.email, 232, 683)
  }

  const qr = await loadImage(await makeQrDataUrl(input.verifyToken))
  ctx.drawImage(qr, 238, 738, 126, 126)

  return canvas.toDataURL('image/png')
}
