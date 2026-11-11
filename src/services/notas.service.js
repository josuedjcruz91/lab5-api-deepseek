const { AppError } = require('../utils/errors');

// Al reiniciar el proceso se pierden las notas y se reinicia la secuencia de IDs.
let notas = [];
let nextId = 1;

function listar() {
  return notas;
}

function buscar(id) {
  const nota = notas.find((nota) => nota.id === id);

  if (!nota) {
    throw new AppError(404, 'Nota no encontrada');
  }

  return nota;
}

function crear({ titulo, contenido }) {
  const nota = { id: nextId++, titulo, contenido };
  notas.push(nota);
  return nota;
}

function eliminar(id) {
  buscar(id);
  notas = notas.filter((nota) => nota.id !== id);
}

module.exports = { listar, buscar, crear, eliminar };
