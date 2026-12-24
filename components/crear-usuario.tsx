'use client';

import { useState } from 'react';
import { Enviar } from './client';

export type Ficha = { id: string; razon_social: string; contacto: string | null; email: string | null; extra?: string | null; tieneUsuario: boolean };

function Etiqueta({ label, ayuda, children }: { label: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {ayuda && <span className="mt-1 block text-xs text-muted-foreground">{ayuda}</span>}
    </label>
  );
}

// Formulario de alta de usuario: al elegir el distribuidor o el cliente trae su contacto y email como punto de partida
export function FormCrearUsuario({
  accion,
  distribuidores,
  clientes,
  clienteInicial,
}: {
  accion: (f: FormData) => void | Promise<void>;
  distribuidores: Ficha[];
  clientes: Ficha[];
  clienteInicial?: string;
}) {
  const [rol, setRol] = useState(clienteInicial ? 'cliente' : 'distribuidor');
  const inicial = clientes.find((c) => c.id === clienteInicial);
  const [entidad, setEntidad] = useState(clienteInicial ?? '');
  const [nombre, setNombre] = useState(inicial ? inicial.contacto || inicial.razon_social : '');
  const [email, setEmail] = useState(inicial?.email ?? '');

  const lista = rol === 'distribuidor' ? distribuidores : rol === 'cliente' ? clientes : [];
  const elegida = lista.find((x) => x.id === entidad);

  function elegir(id: string) {
    setEntidad(id);
    const x = lista.find((y) => y.id === id);
    if (x) {
      setNombre(x.contacto || x.razon_social);
      setEmail(x.email ?? '');
    }
  }

  return (
    <form action={accion} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Etiqueta label="Rol">
        <select
          name="rol"
          value={rol}
          onChange={(e) => {
            setRol(e.target.value);
            setEntidad('');
          }}
          className="input w-full"
        >
          <option value="distribuidor">Distribuidor (portal)</option>
          <option value="vendedor">Vendedor (equipo interno)</option>
          <option value="admin">Administrador</option>
          <option value="cliente">Cliente de la red (vinoteca, restaurante)</option>
          <option value="enologo">Enólogo (bodega: carga y confirma)</option>
          <option value="operario_bodega">Operario de bodega (registra movimientos)</option>
        </select>
      </Etiqueta>
      {rol === 'distribuidor' && (
        <Etiqueta label="Distribuidor *" ayuda="Trae su contacto y email; podés cambiarlos">
          <select name="distribuidor_id" required value={entidad} onChange={(e) => elegir(e.target.value)} className="input w-full">
            <option value="">— Elegí —</option>
            {distribuidores.map((d) => (
              <option key={d.id} value={d.id}>{d.razon_social}{d.tieneUsuario ? ' (ya tiene usuario)' : ''}</option>
            ))}
          </select>
        </Etiqueta>
      )}
      {rol === 'cliente' && (
        <Etiqueta label="Cliente *" ayuda="Trae su contacto y email; podés cambiarlos">
          <select name="cliente_id" required value={entidad} onChange={(e) => elegir(e.target.value)} className="input w-full">
            <option value="">— Elegí —</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>{c.razon_social}{c.extra ? ` (${c.extra})` : ''}{c.tieneUsuario ? ' · ya tiene usuario' : ''}</option>
            ))}
          </select>
        </Etiqueta>
      )}
      {(rol === 'vendedor' || rol === 'admin' || rol === 'enologo' || rol === 'operario_bodega') && <div className="hidden lg:block" />}
      <Etiqueta label="Nombre *">
        <input name="nombre" required value={nombre} onChange={(e) => setNombre(e.target.value)} className="input w-full" />
      </Etiqueta>
      <Etiqueta label="Email *" ayuda={elegida && !elegida.email ? 'Esta ficha no tiene email cargado' : undefined}>
        <input name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input w-full" />
      </Etiqueta>
      <Etiqueta label="Contraseña inicial *" ayuda="Mínimo 8 caracteres; la puede cambiar después">
        <input name="password" required minLength={8} className="input w-full" />
      </Etiqueta>
      <div className="flex items-end"><Enviar>Crear usuario</Enviar></div>
    </form>
  );
}
