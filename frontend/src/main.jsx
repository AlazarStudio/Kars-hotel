import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.jsx'
// Шрифт со своего сервера, а не с Google (152-ФЗ, Р-36): каждая загрузка
// страницы отдавала Google адрес и устройство сотрудника гостиницы.
import '@fontsource-variable/inter'
import './index.css'
import { AuthProvider } from './auth/AuthProvider'
import { redirectToPrimary } from './lib/domainFailover'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
})

function render() {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </QueryClientProvider>
      </BrowserRouter>
    </React.StrictMode>,
  )
}

// Резервный адрес уходит на живой основной до первой отрисовки (domainFailover.js).
redirectToPrimary().then((leaving) => {
  if (!leaving) render()
}, render)
