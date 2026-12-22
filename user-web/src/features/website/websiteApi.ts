import { apiGet, apiSend, apiUploadForm } from '@/shared/api/client'

function ownerQS(email: string) {
  return { ownerEmail: email }
}

export const websiteApi = {
  checkName: (compName: string, excludeId?: number | null, ownerEmail?: string) =>
    apiGet<{ available: boolean; slug: string; message?: string }>('/api/v1/digi-cards/check-name', {
      compName,
      excludeId: excludeId || undefined,
      ownerEmail: ownerEmail || undefined,
    }),

  createBusiness: (body: Record<string, unknown>) =>
    apiSend<Record<string, unknown>>('post', '/api/v1/digi-cards', body),

  getBusiness: (cardId: number, email: string) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/business-name`, ownerQS(email)),

  putBusiness: (cardId: number, body: Record<string, unknown>) =>
    apiSend<Record<string, unknown>>('put', `/api/v1/digi-cards/${cardId}/business-name`, body),

  listThemes: () => apiGet<unknown[]>('/api/v1/digi-cards/themes'),

  getTheme: (cardId: number, email: string) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/theme`, ownerQS(email)),

  putTheme: (cardId: number, email: string, dCss: string) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/theme?ownerEmail=${encodeURIComponent(email)}`, { dCss }),

  getDesignLayout: (cardId: number, email: string) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/design-layout`, ownerQS(email)),

  putDesignLayout: (cardId: number, email: string, designLayout: string) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/design-layout?ownerEmail=${encodeURIComponent(email)}`, { designLayout }),

  getCompany: (cardId: number, email: string) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/company-details`, ownerQS(email)),

  putCompany: (cardId: number, email: string, body: Record<string, unknown>) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/company-details?ownerEmail=${encodeURIComponent(email)}`, body),

  putAppointmentBooking: (cardId: number, email: string, body: { enabled?: boolean; config?: string }) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/appointment-booking?ownerEmail=${encodeURIComponent(email)}`, body),

  uploadCompanyImage: (cardId: number, email: string, kind: 'logo' | 'hero', file: File, onProgress?: (percent: number) => void) => {
    const form = new FormData()
    form.append('ownerEmail', email)
    form.append('kind', kind)
    form.append('file', file)
    return apiUploadForm<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/company-image`, form, onProgress)
  },

  deleteCompanyImage: (cardId: number, email: string, kind: 'logo' | 'hero') =>
    apiSend<Record<string, unknown>>(
      'delete',
      `/api/v1/digi-cards/${cardId}/company-image?ownerEmail=${encodeURIComponent(email)}&kind=${kind}`,
    ),

  getSocial: (cardId: number, email: string) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/social-links`, ownerQS(email)),

  putSocial: (cardId: number, email: string, body: Record<string, unknown>) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/social-links?ownerEmail=${encodeURIComponent(email)}`, body),

  getPayment: (cardId: number, email: string) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/payment-details`, ownerQS(email)),

  putPayment: (cardId: number, email: string, body: Record<string, unknown>) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/payment-details?ownerEmail=${encodeURIComponent(email)}`, body),

  getVideos: (cardId: number, email: string) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/videos`, ownerQS(email)),

  putVideos: (cardId: number, email: string, urls: (string | null)[]) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/videos?ownerEmail=${encodeURIComponent(email)}`, { urls }),

  listProductCategories: (
    cardId: number,
    email: string,
    query?: { businessCategory?: string; search?: string; page?: number; pageSize?: number },
  ) =>
    apiGet<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/product-categories`, {
      ...ownerQS(email),
      businessCategory: query?.businessCategory || undefined,
      search: query?.search || undefined,
      page: query?.page || 1,
      pageSize: query?.pageSize || 20,
    }),

  listProducts: (cardId: number, email: string) =>
    apiGet<unknown[]>(`/api/v1/digi-cards/${cardId}/products`, ownerQS(email)),

  createProduct: (cardId: number, email: string, body: Record<string, unknown>) =>
    apiSend('post', `/api/v1/digi-cards/${cardId}/products?ownerEmail=${encodeURIComponent(email)}`, body),

  updateProduct: (cardId: number, productId: number, email: string, body: Record<string, unknown>) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/products/${productId}?ownerEmail=${encodeURIComponent(email)}`, body),

  deleteProduct: (cardId: number, productId: number, email: string) =>
    apiSend('delete', `/api/v1/digi-cards/${cardId}/products/${productId}?ownerEmail=${encodeURIComponent(email)}`),

  uploadCardImage: (
    cardId: number,
    email: string,
    kind: 'product' | 'offer' | 'gallery' | 'payment',
    file: File,
    onProgress?: (percent: number) => void,
  ) => {
    const form = new FormData()
    form.append('ownerEmail', email)
    form.append('kind', kind)
    form.append('file', file)
    return apiUploadForm<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/card-image`, form, onProgress)
  },

  deleteCardImage: (cardId: number, email: string, imageKey: string) =>
    apiSend(
      'delete',
      `/api/v1/digi-cards/${cardId}/card-image?ownerEmail=${encodeURIComponent(email)}&imageKey=${encodeURIComponent(imageKey)}`,
    ),

  uploadServiceImage: (cardId: number, email: string, file: File, onProgress?: (percent: number) => void) => {
    const form = new FormData()
    form.append('ownerEmail', email)
    form.append('file', file)
    return apiUploadForm<Record<string, unknown>>(`/api/v1/digi-cards/${cardId}/service-image`, form, onProgress)
  },

  deleteServiceImage: (cardId: number, email: string, imageKey: string) =>
    apiSend(
      'delete',
      `/api/v1/digi-cards/${cardId}/service-image?ownerEmail=${encodeURIComponent(email)}&imageKey=${encodeURIComponent(imageKey)}`,
    ),

  listServices: (cardId: number, email: string) =>
    apiGet<unknown[]>(`/api/v1/digi-cards/${cardId}/services`, ownerQS(email)),

  createService: (cardId: number, email: string, body: Record<string, unknown>) =>
    apiSend('post', `/api/v1/digi-cards/${cardId}/services?ownerEmail=${encodeURIComponent(email)}`, body),

  updateService: (cardId: number, serviceId: number, email: string, body: Record<string, unknown>) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/services/${serviceId}?ownerEmail=${encodeURIComponent(email)}`, body),

  deleteService: (cardId: number, serviceId: number, email: string) =>
    apiSend('delete', `/api/v1/digi-cards/${cardId}/services/${serviceId}?ownerEmail=${encodeURIComponent(email)}`),

  listGallery: (cardId: number, email: string) =>
    apiGet<unknown[]>(`/api/v1/digi-cards/${cardId}/gallery`, ownerQS(email)),

  createGallery: (cardId: number, email: string, body: Record<string, unknown>) =>
    apiSend('post', `/api/v1/digi-cards/${cardId}/gallery?ownerEmail=${encodeURIComponent(email)}`, body),

  deleteGallery: (cardId: number, imageId: number, email: string) =>
    apiSend('delete', `/api/v1/digi-cards/${cardId}/gallery/${imageId}?ownerEmail=${encodeURIComponent(email)}`),

  listOffers: (cardId: number, email: string) =>
    apiGet<unknown[]>(`/api/v1/digi-cards/${cardId}/special-offers`, ownerQS(email)),

  createOffer: (cardId: number, email: string, body: Record<string, unknown>) =>
    apiSend('post', `/api/v1/digi-cards/${cardId}/special-offers?ownerEmail=${encodeURIComponent(email)}`, body),

  updateOffer: (cardId: number, offerId: number, email: string, body: Record<string, unknown>) =>
    apiSend('put', `/api/v1/digi-cards/${cardId}/special-offers/${offerId}?ownerEmail=${encodeURIComponent(email)}`, body),

  deleteOffer: (cardId: number, offerId: number, email: string) =>
    apiSend('delete', `/api/v1/digi-cards/${cardId}/special-offers/${offerId}?ownerEmail=${encodeURIComponent(email)}`),
}

export function pickVal(o: Record<string, unknown>, camel: string, pascal: string) {
  return o[camel] ?? o[pascal]
}
