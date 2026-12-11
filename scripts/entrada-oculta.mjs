// Pide un texto en la terminal mostrando * en vez de las letras.
export function preguntarOculto(texto) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(texto);
    let valor = "";
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const alTeclear = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.off("data", alTeclear);
          process.stdout.write("\n");
          resolve(valor.trim());
          return;
        }
        if (ch === "\u0003") process.exit(1); // Ctrl+C
        if (ch === "\u0008" || ch === "\u007f") {
          if (valor.length) {
            valor = valor.slice(0, -1);
            process.stdout.write("\b \b");
          }
          continue;
        }
        if (ch >= " ") {
          valor += ch;
          process.stdout.write("*");
        }
      }
    };
    stdin.on("data", alTeclear);
  });
}
