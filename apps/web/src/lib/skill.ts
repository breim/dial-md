import { API_BASE_URL } from '@/lib/site'

export const getSkillMd = async () => {
  const res = await fetch(`${API_BASE_URL}/skill.md`, {
    next: { revalidate: 300 }
  })

  if (!res.ok) {
    throw new Error(`skill.md upstream returned ${res.status}`)
  }

  return res.text()
}
