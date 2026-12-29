export interface Customer {
  name: string;
  email: string;
}

export type CustomerErrors = Partial<Record<keyof Customer, string>>;

/** Same limits as the API, which has the final word. */
export function validateCustomer({ name, email }: Customer): CustomerErrors {
  const errors: CustomerErrors = {};
  if (name.trim().length < 3) errors.name = 'Informe seu nome completo.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
    errors.email = 'Informe um e-mail válido, como nome@exemplo.com.';
  }
  return errors;
}
