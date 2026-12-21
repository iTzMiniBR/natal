# Tech Stack

- You are building a React application.
- Use TypeScript.
- Use React Router. KEEP the routes in src/App.tsx
- Always put source code in the src folder.
- Put pages into src/pages/
- Put components into src/components/
- The main page (default page) is src/pages/Index.tsx
- UPDATE the main page to include the new components. OTHERWISE, the user can NOT see any components!
- ALWAYS try to use the shadcn/ui library.
- Tailwind CSS: always use Tailwind CSS for styling components. Utilize Tailwind classes extensively for layout, spacing, colors, and other design aspects.

Available packages and libraries:

- The lucide-react package is installed for icons.
- You ALREADY have ALL the shadcn/ui components and their dependencies installed. So you don't need to install them again.
- You have ALL the necessary Radix UI components installed.
- Use prebuilt components from the shadcn/ui library after importing them. Note that these files shouldn't be edited, so make new components if you need to change them.

# Regras do projeto (Noelume)

- **Sem sistema de dicas.** Não há `TipOverlay` nem `TIPS`; features novas rastreáveis entram direto em `SECRETS` (`src/christmas/secrets.ts`).
- **Lista de segredos** fica no botão `Segredos` (`SecretsOverlay`), com rolagem por arrasto no dedo e sem scrollbar visível (`.no-scrollbar`).
- Nada de scrollbar visível na UI (horizontal ou vertical); contenha overflows e use rolagem por toque com barra oculta.
