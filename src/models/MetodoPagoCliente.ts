import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '../config/database';

interface MetodoPagoClienteAttributes {
  id: number;
  cliente_id: number;
  tipo: 'TARJETA' | 'CUENTA_BANCARIA' | 'YAPE' | 'PLIN';
  nombre_referencia: string; // Ej: "Visa Personal", "BCP Ahorros"
  ultimos_digitos?: string; // Para tarjetas: últimos 4 dígitos
  banco?: string; // Nombre del banco
  titular?: string; // Nombre del titular
  numero_cuenta?: string; // Para cuentas bancarias (parcialmente oculto)
  numero_telefono?: string; // Para Yape/Plin
  es_predeterminado: boolean;
  activo: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

interface MetodoPagoClienteCreationAttributes extends Optional<MetodoPagoClienteAttributes, 'id' | 'ultimos_digitos' | 'banco' | 'titular' | 'numero_cuenta' | 'numero_telefono' | 'es_predeterminado' | 'activo'> {}

class MetodoPagoCliente extends Model<MetodoPagoClienteAttributes, MetodoPagoClienteCreationAttributes> implements MetodoPagoClienteAttributes {
  public id!: number;
  public cliente_id!: number;
  public tipo!: 'TARJETA' | 'CUENTA_BANCARIA' | 'YAPE' | 'PLIN';
  public nombre_referencia!: string;
  public ultimos_digitos?: string;
  public banco?: string;
  public titular?: string;
  public numero_cuenta?: string;
  public numero_telefono?: string;
  public es_predeterminado!: boolean;
  public activo!: boolean;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

MetodoPagoCliente.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },
    cliente_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'clientes',
        key: 'id'
      }
    },
    tipo: {
      type: DataTypes.ENUM('TARJETA', 'CUENTA_BANCARIA', 'YAPE', 'PLIN'),
      allowNull: false
    },
    nombre_referencia: {
      type: DataTypes.STRING(100),
      allowNull: false,
      comment: 'Nombre descriptivo del método de pago'
    },
    ultimos_digitos: {
      type: DataTypes.STRING(4),
      allowNull: true,
      comment: 'Últimos 4 dígitos de la tarjeta'
    },
    banco: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    titular: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    numero_cuenta: {
      type: DataTypes.STRING(30),
      allowNull: true,
      comment: 'Número de cuenta parcialmente oculto'
    },
    numero_telefono: {
      type: DataTypes.STRING(15),
      allowNull: true,
      comment: 'Teléfono asociado a Yape/Plin'
    },
    es_predeterminado: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    activo: {
      type: DataTypes.BOOLEAN,
      defaultValue: true
    }
  },
  {
    sequelize,
    tableName: 'metodos_pago_cliente',
    timestamps: true,
    underscored: true
  }
);

export default MetodoPagoCliente;

