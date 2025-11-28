import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '../config/database';

interface CategoriaAttributes {
  id: number;
  nombre: string;
  descripcion?: string;
  // imagen_url?: string; // Removido - columna no existe en BD de producción
  activo: boolean;
  fecha_creacion?: Date;
  fecha_actualizacion?: Date;
}

interface CategoriaCreationAttributes extends Optional<CategoriaAttributes, 'id' | 'activo' | 'fecha_creacion' | 'fecha_actualizacion'> {}

class Categoria extends Model<CategoriaAttributes, CategoriaCreationAttributes> implements CategoriaAttributes {
  public id!: number;
  public nombre!: string;
  public descripcion?: string;
  // public imagen_url?: string; // Removido - columna no existe en BD de producción
  public activo!: boolean;
  public readonly fecha_creacion!: Date;
  public readonly fecha_actualizacion!: Date;
}

Categoria.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },
    nombre: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true
    },
    descripcion: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    // imagen_url: { // Removido - columna no existe en BD de producción
    //   type: DataTypes.STRING(500),
    //   allowNull: true
    // },
    activo: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    }
  },
  {
    sequelize,
    tableName: 'categorias',
    timestamps: true,
    createdAt: 'fecha_creacion',
    updatedAt: 'fecha_actualizacion',
    underscored: true
  }
);

export default Categoria;
