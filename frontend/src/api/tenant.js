import { api } from './client';

export async function loadTerms() {
  return (await api.get('/tenant/hotel-setup/terms')).data;
}

export async function sendOffer(body) {
  return (await api.post('/tenant/hotel-setup/offer', body)).data;
}

export async function hotelSetupStatus() {
  return (await api.get('/tenant/hotel-setup')).data;
}

export async function submitHotelSetup(revision) {
  return (await api.post('/tenant/hotel-setup/submit', {}, {
    headers: { 'X-Setup-Revision': revision },
  })).data;
}

export async function getTenantSettings() {
  const { data } = await api.get('/tenant/settings');
  return data;
}

export async function updateTenantSettings(payload) {
  const { data } = await api.patch('/tenant/settings', payload);
  return data;
}

export async function uploadTenantLogo(file) {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post('/tenant/logo', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data; // updated tenant (incl. logoUrl)
}

export async function removeTenantLogo() {
  const { data } = await api.delete('/tenant/logo');
  return data; // updated tenant (logoUrl = null)
}

export async function addGalleryPhoto(file) {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post('/tenant/gallery', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data; // updated tenant (incl. galleryPhotos)
}

// Replace the whole gallery: reorder (first = cover) and/or remove photos.
export async function updateGallery(photos) {
  const { data } = await api.patch('/tenant/gallery', { photos });
  return data; // updated tenant
}

/* Оферта PMS с поручением (152-ФЗ, план 13.11). */
export async function getOfferStatus() {
  const { data } = await api.get('/tenant/offer');
  return data;
}

export async function acceptOffer(payload) {
  const { data } = await api.post('/tenant/offer/accept', payload);
  return data;
}
