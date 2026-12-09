import type { Dispatch, SetStateAction } from 'react'
import {
  type WaContext,
  type WaTemplatesStore,
} from '@/features/portal/customerManagerModel'

export function CustomerShareModal({
  open,
  setShareOpen,
  shareContext,
  shareMsg,
  setShareMsg,
  templateNotice,
  waTemplateRows,
  selectedTemplateId,
  waTemplates,
  selectTemplate,
  sendWhatsApp,
  saveSelectedTemplate,
  saveAsDefaultTemplate,
}: {
  open: boolean
  setShareOpen: Dispatch<SetStateAction<boolean>>
  shareContext: WaContext
  shareMsg: string
  setShareMsg: Dispatch<SetStateAction<string>>
  templateNotice: string | null
  waTemplateRows: Array<{ id: string; name: string; text: string }>
  selectedTemplateId: string
  waTemplates: WaTemplatesStore
  selectTemplate: (id: string) => void
  sendWhatsApp: () => void
  saveSelectedTemplate: () => void
  saveAsDefaultTemplate: () => void
}) {
  if (!(open)) return null
  return (
        <div className="mw-modal mw-modal-light share-offer-modal is-open" id="shareOfferModal" role="dialog" aria-modal>
          <div className="mw-modal-backdrop" onClick={() => setShareOpen(false)} />
          <div className="mw-modal-panel mw-modal-xl">
            <div className="mw-modal-header">
              <h2 className="mw-modal-title mw-modal-action-title">
                <i className="fa-brands fa-whatsapp" aria-hidden />{' '}
                <span>
                  {shareContext === 'whatsapp' ? 'Send WhatsApp Message' : 'Share Offer on WhatsApp'}
                </span>
              </h2>
              <button type="button" className="mw-modal-close" aria-label="Close" onClick={() => setShareOpen(false)}>
                <span aria-hidden>×</span>
              </button>
            </div>

            <div className="mw-modal-body">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-6">
                <div className="lg:col-span-7">
                  <label className="mb-2 block text-sm font-semibold text-slate-800" htmlFor="offerMessage">
                    Message
                  </label>
                  <div className="wa-message-field relative">
                    <textarea
                      id="offerMessage"
                      className="form-control min-h-[220px] w-full resize-y rounded-lg border border-slate-200 pb-7 text-sm leading-relaxed"
                      rows={12}
                      maxLength={2000}
                      placeholder="Your message…"
                      value={shareMsg}
                      onChange={(e) => setShareMsg(e.target.value)}
                    />
                    <div className="wa-char-count pointer-events-none absolute bottom-2 right-2.5 text-[11px] text-slate-400">
                      {shareMsg.length}/2000
                    </div>
                  </div>
                  <p className="mt-2 mb-0 text-xs text-slate-500">
                    Placeholders: [Business Name], [Area, City], [ShareBizz Link], [Customer Name]
                  </p>
                  <div className="tracker-subtle-box mt-3 rounded-lg border border-[#d9e7ff] bg-[#f2f7ff] px-3 py-2.5 text-xs text-[#2c456e]">
                    <strong>Use templates for fast messaging</strong>
                    <ul className="mt-2 mb-0 list-disc pl-4">
                      <li>Save your custom message as template.</li>
                      <li>Set any template as default for quick use.</li>
                    </ul>
                  </div>
                  {templateNotice ? (
                    <p className="mt-2 mb-0 text-sm font-medium text-emerald-600">{templateNotice}</p>
                  ) : null}
                </div>

                <div className="lg:col-span-5">
                  <div className="wa-template-head mb-2.5">
                    <span className="wa-template-title block text-sm font-bold text-[#1a2744]">Choose Template</span>
                  </div>
                  <div id="waTemplateList" role="radiogroup" aria-label="Templates" className="space-y-2">
                    {waTemplateRows.map((item) => {
                      const active = selectedTemplateId === item.id
                      const isDefault = (waTemplates.defaultId || 'default') === item.id
                      const preview = (item.text || '').replace(/\s+/g, ' ').trim().slice(0, 80)
                      return (
                        <label
                          key={item.id}
                          className={`template-item flex w-full cursor-pointer items-start gap-2 rounded-lg border p-3 ${
                            active
                              ? 'border-[#6ea8ff] bg-[#eef5ff]'
                              : 'border-[#e2e7f2] bg-white hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="radio"
                            name="waTemplateRadio"
                            className="mt-1"
                            checked={active}
                            onChange={() => selectTemplate(item.id)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="template-name-row flex items-center justify-between gap-2">
                              <span className="template-name text-[13px] font-bold text-[#0d4fbf]">{item.name}</span>
                              {isDefault ? (
                                <span className="template-default-badge rounded bg-[#28a745] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  DEFAULT
                                </span>
                              ) : null}
                            </span>
                            <div className="template-preview mt-1 text-xs leading-snug text-[#5c6b85]">
                              {preview || <span className="text-muted">Empty template</span>}
                            </div>
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="mw-modal-footer wa-popup-footer flex flex-col items-stretch justify-end gap-2 md:flex-row md:items-center">
              <button type="button" className="btn btn-success order-1" onClick={sendWhatsApp}>
                <i className="fa-brands fa-whatsapp me-1" aria-hidden />
                Send on WhatsApp
              </button>
              <button type="button" className="btn btn-outline-primary order-2" onClick={saveSelectedTemplate}>
                Save Template
              </button>
              <button type="button" className="btn btn-outline-primary order-3" onClick={saveAsDefaultTemplate}>
                Save as Default
              </button>
              <button type="button" className="btn btn-danger order-4" onClick={() => setShareOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
  )
}
