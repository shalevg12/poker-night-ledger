import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Count } from './screens/Count'
import { Leaderboard } from './screens/Leaderboard'
import { LiveTable } from './screens/LiveTable'
import { NewNight } from './screens/NewNight'
import { Settlement } from './screens/Settlement'
import { Start } from './screens/Start'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Start />} />
        <Route path="/g/:groupId/new" element={<NewNight />} />
        <Route path="/n/:nightId" element={<LiveTable />} />
        <Route path="/n/:nightId/count" element={<Count />} />
        <Route path="/n/:nightId/settle" element={<Settlement />} />
        <Route path="/g/:groupId/leaderboard" element={<Leaderboard />} />
      </Routes>
    </BrowserRouter>
  )
}
