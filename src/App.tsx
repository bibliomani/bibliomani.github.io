import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import { AuthProvider } from './lib/auth'
import { Layout, RequireAuth, Spinner } from './components/Layout'
import { BookDetail, Catalog, Home, NotFound, Privacy, Publish } from './pages/Public'
import { Login, ToLogin } from './pages/Auth'
import { Account, Submit, SubmissionView } from './pages/Author'

// Staff screens load only for staff, keeping the public site light.
const staff = () => import('./pages/staff/Staff')
const owner = () => import('./pages/staff/Owner')
const StaffLayout = lazy(() => staff().then((m) => ({ default: m.StaffLayout })))
const MyTasks = lazy(() => staff().then((m) => ({ default: m.MyTasks })))
const SubmissionsList = lazy(() => staff().then((m) => ({ default: m.SubmissionsList })))
const StaffSubmission = lazy(() => staff().then((m) => ({ default: m.StaffSubmission })))
const BooksAdmin = lazy(() => owner().then((m) => ({ default: m.BooksAdmin })))
const PricingAdmin = lazy(() => owner().then((m) => ({ default: m.PricingAdmin })))
const StagesAdmin = lazy(() => owner().then((m) => ({ default: m.StagesAdmin })))
const TeamAdmin = lazy(() => owner().then((m) => ({ default: m.TeamAdmin })))

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <AuthProvider>
        <ScrollTop />
        <Layout>
          <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/books" element={<Catalog />} />
            <Route path="/books/:slug" element={<BookDetail />} />
            <Route path="/publish" element={<Publish />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<ToLogin />} />
            <Route path="/forgot" element={<ToLogin />} />
            <Route path="/reset" element={<ToLogin />} />
            <Route path="/submit" element={<RequireAuth><Submit /></RequireAuth>} />
            <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
            <Route path="/account/s/:id" element={<RequireAuth><SubmissionView /></RequireAuth>} />
            <Route path="/staff" element={<RequireAuth staff><StaffLayout /></RequireAuth>}>
              <Route index element={<MyTasks />} />
              <Route path="submissions" element={<SubmissionsList />} />
              <Route path="s/:id" element={<StaffSubmission />} />
              <Route path="books" element={<BooksAdmin />} />
              <Route path="pricing" element={<PricingAdmin />} />
              <Route path="stages" element={<StagesAdmin />} />
              <Route path="team" element={<TeamAdmin />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </Layout>
      </AuthProvider>
    </BrowserRouter>
  )
}
