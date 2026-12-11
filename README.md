# Ferrite ASM Studio (Standalone AI Studio Project)

Standalone React + Vite + Tailwind + Express workbench for **Ferrite ASM** (`dev.ferrite.asm` · v1.0.0).

Includes:
- **Simulator** — Interactive AMOLED `#000000` Android phone preview (Chat + Models + toggleable native tools)
- **Code Workbench** — Live configuration + syntax viewer for all generated Gradle, C++/GAS, Kotlin, and Compose files
- **Specs & CI** — ARM64 NEON / Gemma 4 kernel matrix, zero-login public GGUF mirrors, Termux Android push command
- **CUSTOM_INSTRUCTIONS.md** — Dedicated ASM-only Custom Instructions (< 10 KB, well under AI Studio's 24 KB limit)

## Move Into a New Google AI Studio Project (3 Steps)

1. **Push this unzipped folder to the 3rd branch (`asm-lab-studio`) of `FERRITE.git`** using Termux:
   ```bash
   mkdir -p ~/FERRITE_ASM_STUDIO && \
cd ~/FERRITE_ASM_STUDIO && \
rm -rf * .github .git .gitignore .env.example && \
unzip -o "$(ls -t ~/storage/downloads/ferrite-asm-studio-app*.zip | head -n 1)" && \
git init && \
git config user.name "siki2solo" && \
git config user.email "siki2solo@gmail.com" && \
git add . && \
git commit -m "Ferrite ASM Studio standalone web app" && \
git branch -M asm-lab-studio && \
(git remote set-url origin https://github.com/siki2solo/FERRITE.git 2>/dev/null || git remote add origin https://github.com/siki2solo/FERRITE.git) && \
git push -u origin asm-lab-studio --force
   ```
2. **Import into Google AI Studio Build**:
   - Create a new project in Google AI Studio Build and choose **Import from GitHub**.
   - Select `siki2solo/FERRITE` and pick the `asm-lab-studio` branch.
3. **Attach Custom Instructions**:
   - Open `CUSTOM_INSTRUCTIONS.md` from this bundle (or copy it from the **Specs & CI** tab) and paste it into your new AI Studio project's **Custom Instructions**.
