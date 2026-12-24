'use client';
import type { ButtonHTMLAttributes } from 'react';

/**
 * Botón de envío que manda su `name`/`value` dentro del formulario. Con las server actions, el valor del botón
 * tocado no siempre llega al FormData; este botón lo copia a un campo oculto antes de enviar.
 */
export function BotonValor({ name, value, onClick, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { name: string; value: string }) {
  return (
    <button {...resto} type="submit" name={name} value={value}
      onClick={(e) => {
        const form = e.currentTarget.form;
        if (form) {
          let campo = form.querySelector<HTMLInputElement>(`input[type="hidden"][data-boton="${name}"]`);
          if (!campo) {
            campo = document.createElement('input');
            campo.type = 'hidden'; campo.name = name; campo.dataset.boton = name;
            form.appendChild(campo);
          }
          campo.value = value;
        }
        onClick?.(e);
      }} />
  );
}
