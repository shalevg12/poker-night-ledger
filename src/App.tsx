import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { LiveTable } from './screens/LiveTable'
import { NewNight } from './screens/NewNight'
import { Start } from './screens/Start'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/g/:groupId/new" element={<NewNight />} />
        <Route path="/n/:nightId" element={<LiveTable />} />
      </Routes>
    </BrowserRouter>
  )
}
